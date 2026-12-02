# Makes the Chrome Web Store screenshots (1280x800) and the 440x280 promo tile.
import json, os, re, time, random
os.environ['PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS'] = '1'
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
EXT = os.path.abspath(os.path.join(HERE, '..', '..', 'extension'))
OUT = os.path.abspath(os.path.join(HERE, '..', '..', 'store')); os.makedirs(OUT, exist_ok=True)
CONV = '11111111-2222-3333-4444-555555555555'
conv = {'current_leaf_message_uuid': 'm2', 'chat_messages': [
  {'uuid': 'm1', 'parent_message_uuid': None, 'sender': 'human', 'index': 0, 'content': [{'type': 'text', 'text': "here's the Westgard chart for Level 1 glucose controls, runs 1-20"}]},
  {'uuid': 'm2', 'parent_message_uuid': 'm1', 'sender': 'assistant', 'index': 1, 'content': [{'type': 'text', 'text': 'Run 14 breaks the 2-2s rule on Level 1. And the Level 2 chart has a slow upward trend from run 9.'}]}]}
def route_claude(route):
  u = route.request.url
  if '/editor.bundle.js' in u: return route.fulfill(path=os.path.join(HERE, 'editor.bundle.js'), content_type='application/javascript')
  if u.endswith('/api/organizations'): return route.fulfill(json=[{'uuid': 'org'}])
  if f'/chat_conversations/{CONV}' in u: return route.fulfill(json=conv)
  return route.fulfill(path=os.path.join(HERE, 'demo_page.html'), content_type='text/html')
def route_api(route):
  flags = [{'quote': 'it', 'factor': 'vague', 'tier': 'big', 'confidence': 'high', 'why': 'Two charts are in play. Which one?', 'fix': 'the Level 1 chart', 'points_to': '#2: the Level 1 chart (run 14)'}]
  return route.fulfill(json={'content': [{'type': 'text', 'text': json.dumps({'flags': flags, 'new_chat': {'suggest': False, 'why': ''}})}], 'usage': {'input_tokens': 900, 'output_tokens': 90}})
random.seed(7)
types = ['vague', 'buried', 'bolted', 'distractor', 'scrambled', 'lookalike']
def gems(n): return [{'type': random.choice(types) if random.random() > .25 else 'tanzanite', 'size': 2 if random.random() < .1 else 1, 't': 1} for _ in range(n)]
with sync_playwright() as p:
  ctx = p.chromium.launch_persistent_context(os.path.join(HERE, '.store-rec'), headless=False, executable_path=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'),
    args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'], viewport={'width': 914, 'height': 571}, device_scale_factor=1.4)
  ctx.route('https://claude.ai/**', route_claude); ctx.route('https://api.anthropic.com/**', route_api)
  sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
  sw.evaluate("chrome.storage.local.set(" + json.dumps({'pcApiKey': 'demo', 'pcSettings': {'pauseMs': 900, 'chestSize': 50, 'minModelChars': 10},
    'pcTreasure': {'gems': gems(41), 'chests': [{'closedAt': 1764000000000, 'gems': gems(50)}, {'closedAt': 1764500000000, 'gems': gems(50)}, {'closedAt': 1764800000000, 'gems': gems(50)}]}}) + ")")
  pg = ctx.new_page()
  def cap(t, ms=1800):
    pg.evaluate("t => { const c = document.getElementById('cap'); if (c) { c.textContent = t; c.style.opacity = t ? 1 : 0; } }", t); pg.wait_for_timeout(ms)
  pg.goto(f'https://claude.ai/chat/{CONV}'); pg.wait_for_selector('[data-testid=chat-input]'); pg.wait_for_timeout(1500)
  ed = pg.locator('[data-testid=chat-input]'); ed.click()
  def shot(name, caption):
    cap(caption, 700); pg.screenshot(path=os.path.join(OUT, name))
  pg.keyboard.type('can you redo it shorter', delay=20); pg.wait_for_timeout(2600)
  pg.keyboard.press('Control+Home')
  for _ in range(14): pg.keyboard.press('ArrowRight')
  pg.wait_for_timeout(600)
  shot('screenshot-1-fix-card.png', 'The model reads the chat and names what "it" means. Press Tab to accept.')
  pg.keyboard.press('Tab'); pg.wait_for_timeout(300)
  ed.click(); pg.keyboard.press('Control+a'); pg.keyboard.press('Backspace')
  pg.keyboard.type('summarize the Level 1 chart. also make me a grocery list, and use the latter format', delay=5); pg.wait_for_timeout(900)
  pg.keyboard.press('End')
  shot('screenshot-2-gem-underlines.png', 'Each kind of problem gets its own gem color, right on the words')
  pg.keyboard.press('Control+a'); pg.keyboard.press('Backspace'); pg.keyboard.type('can you redo the Level 1 chart shorter', delay=5); pg.wait_for_timeout(300)
  pg.evaluate("window.__nextReply = 'Here is the Level 1 chart, shorter: run 14 breaks 2-2s, so reject it.'")
  pg.keyboard.press('End'); pg.keyboard.press('Enter'); pg.wait_for_timeout(1500)
  reply = pg.locator('[data-testid=assistant-message]').nth(pg.locator('[data-testid=assistant-message]').count() - 1)
  reply.locator('.pc-heart').click(); pg.wait_for_timeout(250)
  shot('screenshot-3-tanzanite-like.png', 'Every prompt adds a gem to your chest. Likes add a tanzanite.')
  pg.wait_for_timeout(1200)
  pg.focus('.pc-profile'); pg.keyboard.press('q'); pg.wait_for_timeout(900)
  shot('screenshot-4-quiet-off.png', 'Profiles, plus Quiet or Off for any chat or Project')
  op = ctx.new_page(); op.set_viewport_size({'width': 914, 'height': 571})
  op.goto(f"chrome-extension://{sw.url.split('/')[2]}/options.html"); op.wait_for_timeout(600)
  op.evaluate("() => window.scrollTo(0, 95)"); op.wait_for_timeout(300)
  op.screenshot(path=os.path.join(OUT, 'screenshot-5-treasure.png'))
  # promo tile
  tile = ctx.new_page(); tile.set_viewport_size({'width': 440, 'height': 280})
  icon = open(os.path.join(HERE, '..', '..', 'docs', 'icon.svg')).read().replace('width="128" height="128"', 'width="120" height="120"')
  tile.set_content(f"""<html><body style="margin:0;width:440px;height:280px;display:flex;align-items:center;gap:18px;padding:0 30px;box-sizing:border-box;
    background:linear-gradient(135deg,#2b2240,#3b2f8f 60%,#5b5bc8);font-family:system-ui,sans-serif;color:#fff">{icon}
    <div><div style="font-size:34px;font-weight:800;letter-spacing:.3px">Prompt Carat</div>
    <div style="font-size:16px;opacity:.92;margin-top:6px;line-height:1.35">A spellcheck for your prompts<br>on claude.ai, graded like a gem</div></div></body></html>""")
  tile.screenshot(path=os.path.join(OUT, 'promo-tile-440x280.png'))
  ctx.close()
  # exact store sizes, no transparency
  from PIL import Image
  import glob
  for f in glob.glob(os.path.join(OUT, 'screenshot-*.png')):
    im = Image.open(f).convert('RGB'); c = Image.new('RGB', (1280, 800), im.getpixel((5, 5))); c.paste(im, (0, 0)); c.save(f)
  t = os.path.join(OUT, 'promo-tile-440x280.png'); Image.open(t).convert('RGB').resize((440, 280), Image.LANCZOS).save(t)
print('store images done')
