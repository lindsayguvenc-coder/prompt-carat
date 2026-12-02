# Records the README demo: a slower, captioned walk-through on the stand-in claude.ai page.
import json, os, re, time, random
os.environ['PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS'] = '1'
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
EXT = os.path.abspath(os.path.join(HERE, '..', '..', 'extension'))
OUT = os.path.join(HERE, 'demo-out'); os.makedirs(OUT, exist_ok=True)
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
  ctx = p.chromium.launch_persistent_context(os.path.join(HERE, '.demo-rec'), headless=False, executable_path=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'),
    args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}'], viewport={'width': 1000, 'height': 640},
    record_video_dir=OUT, record_video_size={'width': 1000, 'height': 640})
  ctx.route('https://claude.ai/**', route_claude); ctx.route('https://api.anthropic.com/**', route_api)
  sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
  sw.evaluate("chrome.storage.local.set(" + json.dumps({'pcApiKey': 'demo', 'pcSettings': {'pauseMs': 900, 'chestSize': 50, 'minModelChars': 10},
    'pcTreasure': {'gems': gems(41), 'chests': [{'closedAt': 1764000000000, 'gems': gems(50)}, {'closedAt': 1764500000000, 'gems': gems(50)}, {'closedAt': 1764800000000, 'gems': gems(50)}]}}) + ")")
  pg = ctx.new_page()
  def cap(t, ms=1800):
    pg.evaluate("t => { const c = document.getElementById('cap'); if (c) { c.textContent = t; c.style.opacity = t ? 1 : 0; } }", t); pg.wait_for_timeout(ms)
  pg.goto(f'https://claude.ai/chat/{CONV}'); pg.wait_for_selector('[data-testid=chat-input]'); pg.wait_for_timeout(1500)
  ed = pg.locator('[data-testid=chat-input]'); ed.click()
  cap('Prompt Carat: a spellcheck for your prompts', 1600)
  pg.keyboard.type('can you redo it shorter', delay=85)
  cap('Problems get a gem-colored underline as you type', 2200)
  pg.wait_for_timeout(1200)
  pg.keyboard.press('Control+Home')
  for _ in range(14): pg.keyboard.press('ArrowRight')
  cap('The model reads the chat and works out what "it" means', 2600)
  cap('Press Tab to accept the fix', 900)
  pg.keyboard.press('Tab'); pg.wait_for_timeout(1500)
  cap('Enter still sends, exactly like normal', 900)
  pg.evaluate("window.__nextReply = 'Here is the Level 1 chart, shorter: run 14 breaks 2-2s, so reject it.'")
  pg.keyboard.press('End'); pg.keyboard.press('Enter'); pg.wait_for_timeout(1600)
  cap('Every prompt adds a gem to your chest. Likes add a tanzanite', 1000)
  reply = pg.locator('[data-testid=assistant-message]').nth(pg.locator('[data-testid=assistant-message]').count() - 1)
  reply.locator('.pc-heart').click(); pg.wait_for_timeout(2000)
  cap('Quiet or Off, for any chat or Project', 700)
  pg.focus('.pc-profile'); pg.keyboard.press('q'); pg.wait_for_timeout(1900)
  cap('', 100)
  op = ctx.new_page(); op.set_viewport_size({'width': 1000, 'height': 640})
  op.goto(f"chrome-extension://{sw.url.split('/')[2]}/options.html"); op.wait_for_timeout(500)
  op.evaluate("""() => { const c = document.createElement('div'); c.id = 'cap'; c.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#2b2240;color:#fff;font:600 17px system-ui;padding:9px 18px;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.25);z-index:9'; c.textContent = 'Full chests pile up in your dragon\\'s hoard'; document.body.appendChild(c); window.scrollTo(0, 110); }""")
  op.wait_for_timeout(4200)
  pg.close(); op.close(); ctx.close()
print('recorded')
