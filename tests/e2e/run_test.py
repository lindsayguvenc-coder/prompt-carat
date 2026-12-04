import json, os, re, shutil, time, sys
os.environ['PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS'] = '1'
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
EXT = os.path.abspath(os.path.join(HERE, '..', '..', 'extension'))
MOCK = HERE
ORG = 'aaaaaaaa-0000-0000-0000-000000000000'
CONV = '11111111-2222-3333-4444-555555555555'
OUT = os.path.join(HERE, 'out')
os.makedirs(OUT, exist_ok=True)

conv = {
  'project_uuid': 'pppppppp-0000-0000-0000-000000000000',
  'current_leaf_message_uuid': 'm3',
  'chat_messages': [
    {'uuid': 'm1', 'parent_message_uuid': None, 'sender': 'human', 'index': 0,
     'content': [{'type': 'text', 'text': "here's the Westgard chart for level 1 controls " + 'x' * 8000}]},
    {'uuid': 'm2', 'parent_message_uuid': 'm1', 'sender': 'assistant', 'index': 1,
     'content': [{'type': 'thinking', 'thinking': 'skip me'}, {'type': 'text', 'text': 'Got it, run 14 shows a 2-2s violation. ' + 'y' * 8000 + ' Which chart do you mean, level 1 or level 2?'}]},
    {'uuid': 'mX', 'parent_message_uuid': 'm1', 'sender': 'assistant', 'index': 1,
     'content': [{'type': 'text', 'text': 'an abandoned branch ' + 'z' * 50000}]},
    {'uuid': 'm3old', 'parent_message_uuid': 'm2', 'sender': 'human', 'index': 2, 'created_at': '2026-12-01T10:00:00Z',
     'content': [{'type': 'text', 'text': 'old version of the level 2 question'}]},
    {'uuid': 'm3', 'parent_message_uuid': 'm2', 'sender': 'human', 'index': 2, 'created_at': '2026-12-01T10:05:00Z',
     'content': [{'type': 'text', 'text': 'and the level 2 chart?'}]},
  ]}

API_MODE = {'mode': 'normal'}
model_calls = []
conv_reads = []
def model_reply(draft):
  flags = []
  if re.search(r'\bit\b', draft):
    flags.append({'quote': 'it', 'factor': 'vague', 'tier': 'big', 'confidence': 'high',
                  'why': 'Which chart? Two are in play.', 'fix': 'the level 1 westgard chart', 'points_to': '#1: level 1 chart'})
  if 'latter' in draft:
    flags.append({'quote': 'the latter', 'factor': 'vague', 'tier': 'big', 'confidence': 'medium',
                  'why': 'Latter of what?', 'fix': 'the 2-2s rule', 'points_to': '#2'})
  return {'content': [{'type': 'text', 'text': json.dumps({'flags': flags, 'new_chat': {'suggest': False, 'why': ''}})}],
          'usage': {'input_tokens': 1200, 'output_tokens': 80}}

def route_claude(route):
  url = route.request.url
  if '/editor.bundle.js' in url:
    return route.fulfill(path=f'{MOCK}/editor.bundle.js', content_type='application/javascript')
  if url.endswith('/api/organizations'):
    return route.fulfill(json=[{'uuid': ORG}])
  if '/chat_conversations/' in url and CONV not in url and 'chat_conversations_v2' not in url:
    conv_reads.append(url)
    return route.fulfill(status=503, body='down')
  if f'/chat_conversations/{CONV}' in url:
    conv_reads.append(url)
    return route.fulfill(json=conv)
  return route.fulfill(path=f'{MOCK}/page.html', content_type='text/html')

def route_api(route):
  body = json.loads(route.request.post_data or '{}')
  model_calls.append({'headers': route.request.headers, 'body': body})
  user = body['messages'][0]['content']
  draft = user.split('DRAFT (not sent yet):\n', 1)[1]
  m = API_MODE['mode']
  if m == 'html':
    evil = {'flags': [{'quote': 'it', 'factor': 'vague', 'tier': 'big', 'confidence': 'high',
             'why': '<img src=x onerror="window.__pwned=1">', 'fix': '<b>bold</b> fix', 'points_to': '<script>window.__pwned=2</script>'}]}
    return route.fulfill(json={'content': [{'type': 'text', 'text': json.dumps(evil)}], 'usage': {'input_tokens': 1, 'output_tokens': 1}})
  if m == 'garbage':
    return route.fulfill(json={'content': [{'type': 'text', 'text': 'I love this prompt so much!!'}], 'usage': {}})
  if m == 'error500':
    return route.fulfill(status=500, json={'error': {'message': 'internal <i>oops</i>'}})
  return route.fulfill(json=model_reply(draft))

results = []
def check(name, ok, detail=''):
  results.append((name, bool(ok), detail))
  print(('PASS ' if ok else 'FAIL ') + name + (('  -- ' + str(detail)) if detail else ''))

def editor_text(page):
  return page.evaluate("document.querySelector('[data-testid=chat-input]').innerText.replace(/\\n+$/,'')")

def caret_into(page, word):
  # place the caret inside `word` with real key presses
  txt = editor_text(page)
  i = txt.index(word) + 1
  page.keyboard.press('Control+Home')
  for _ in range(i): page.keyboard.press('ArrowRight')

# Start from a clean Chrome profile every run, or leftover data from the last run breaks the checks.
shutil.rmtree(os.path.join(HERE, '.profile'), ignore_errors=True)

with sync_playwright() as p:
  ctx = p.chromium.launch_persistent_context(
    os.path.join(HERE, '.profile'), headless=False, executable_path=os.environ.get('CHROME_PATH', '/usr/bin/google-chrome'),
    args=[f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--window-size=1100,800'],
    viewport={'width': 1100, 'height': 760}, record_video_dir=OUT, record_video_size={'width': 1100, 'height': 760})
  ctx.route('https://claude.ai/**', route_claude)
  ctx.route('https://api.anthropic.com/**', route_api)
  sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
  sw.evaluate("""chrome.storage.local.set({pcApiKey:'sk-ant-test-temp', pcSettings:{enabled:true, modelMode:'pause', pauseMs:1500,
     model:'claude-haiku-5-5', dailyCap:150, contextTokens:20000, newChatPct:70, showMeter:true, sensitivity:'normal', fade:true,
     threadChars:40000, minModelChars:10, chestSize:5, factors:{vague:true,buried:true,bolted:true,distractor:true,scrambled:true,lookalike:true}}})""")

  sw.evaluate("""(() => {
    const normHash = (text) => { const s = String(text||'').toLowerCase().replace(/[^a-z0-9]+/g,'').slice(0,160); let h=5381;
      for (let i=0;i<s.length;i++) h=((h<<5)+h+s.charCodeAt(i))|0; return s.length+':'+(h>>>0).toString(36); };
    const C = '11111111-2222-3333-4444-555555555555';
    const m1 = "here's the Westgard chart for level 1 controls " + 'x'.repeat(8000);
    return chrome.storage.local.set({ pcLog: [
      { conv: C, t: 1, hash: normHash(m1), factors: ['vague'], kw: [], outcome: {} },
      { conv: C, t: 2, hash: normHash('old version of the level 2 question'), factors: [], kw: [], outcome: {} } ] });
  })()""")
  page = ctx.new_page()
  page.goto(f'https://claude.ai/chat/{CONV}')
  page.wait_for_selector('[data-testid=chat-input]')
  time.sleep(1.5)
  ed = page.locator('[data-testid=chat-input]')
  ed.click()

  # 1. Rules flag as you type
  page.keyboard.type('can you redo it shorter', delay=40)
  page.wait_for_timeout(int(0.4*1000))
  check('rules underline appears for "it"', page.locator('#pc-layer .pc-hl').count() >= 1)
  bar = page.locator('#pc-bar').inner_text()
  m = re.search(r'Thread space ~(\d+)%', bar)
  # thread: m1 + m2 text only (branch mX and thinking skipped) ≈ 16100 chars ≈ 4025 tokens of 20000 → ~20%
  check('space meter shows and follows the current branch only', m and 18 <= int(m.group(1)) <= 23, bar.replace('\n', ' | '))
  page.screenshot(path=f'{OUT}/1-rules.png')

  # 1b. Thread-derived outcomes on earlier prompts
  page.wait_for_timeout(800)
  seeded = sw.evaluate("chrome.storage.local.get('pcLog').then(s=>s.pcLog)")
  check('Claude asking "which chart do you mean?" is logged on the prompt before it', seeded[0]['outcome'].get('asked') and seeded[0].get('replyTok', 0) > 1000, seeded[0].get('outcome'))
  check('an edited-and-resent prompt is logged as a redo', seeded[1]['outcome'].get('edited') is True, seeded[1].get('outcome'))

  # 1c. Profiles: chat choice, then Project
  page.focus('.pc-profile'); page.keyboard.press('c')  # real key press, like you choosing
  page.wait_for_timeout(400)
  pc = sw.evaluate("chrome.storage.local.get('pcProfiles').then(s=>s.pcProfiles)")
  check('picking a profile on the bar sets it for this chat', pc and pc['byChat'].get(CONV) == 'cost' and 'this chat' in page.locator('#pc-bar').inner_text())
  page.locator('.pc-proj').click()
  page.wait_for_timeout(400)
  pc = sw.evaluate("chrome.storage.local.get('pcProfiles').then(s=>s.pcProfiles)")
  check('"use for Project" sets the Project profile and clears the chat override',
        pc['byProject'].get('pppppppp-0000-0000-0000-000000000000') == 'cost' and CONV not in pc['byChat'] and 'Project' in page.locator('#pc-bar').inner_text(),
        page.locator('#pc-bar').inner_text().replace('\n', ' | '))
  page.screenshot(path=f'{OUT}/1c-profiles.png')
  ed.click()
  page.keyboard.press('End')

  # 2. Model check after a pause, full thread sent
  for _ in range(40):
    if model_calls: break
    page.wait_for_timeout(int(0.2*1000))
  page.wait_for_timeout(int(1*1000))
  check('model was called once after the pause', len(model_calls) == 1, f'calls={len(model_calls)}')
  if model_calls:
    c = model_calls[0]
    user = c['body']['messages'][0]['content']
    check('model saw the whole current branch (#1..#3), not the abandoned one', '#1 user' in user and '#3 user' in user and 'abandoned' not in user and 'skip me' not in user)
    check('browser-access header set', c['headers'].get('anthropic-dangerous-direct-browser-access') == 'true')
  caret_into(page, 'it ')
  page.wait_for_timeout(int(0.4*1000))
  card = page.locator('#pc-card')
  check('fix card shows with model fix + points_to', card.is_visible() and 'level 1 westgard chart' in card.inner_text(), card.inner_text().replace('\n', ' | ') if card.is_visible() else 'hidden')
  page.screenshot(path=f'{OUT}/2-card.png')

  # 3. Untrusted Tab is blocked (hard stop)
  page.evaluate("document.querySelector('[data-testid=chat-input]').dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}))")
  page.wait_for_timeout(int(0.3*1000))
  check('synthetic (untrusted) Tab changes nothing', editor_text(page) == 'can you redo it shorter', editor_text(page))

  # 4. Real Tab accepts
  page.keyboard.press('Tab')
  page.wait_for_timeout(int(0.4*1000))
  check('real Tab accepts the fix', editor_text(page) == 'can you redo the level 1 westgard chart shorter', editor_text(page))
  check('accepting a fix sparkles (amethyst)', page.locator('.pc-sparkles .pc-sparkle').count() >= 5)
  check('nothing was sent', page.evaluate('window.__sent.length') == 0)
  page.screenshot(path=f'{OUT}/3-accepted.png')

  # 4b. Noise cap: four vague phrases, only 3 underlined
  page.keyboard.press('Control+a'); page.keyboard.press('Backspace')
  page.keyboard.type('use the latter and the other one and that thing and the former', delay=10)
  page.wait_for_timeout(500)
  check('noise cap: 4 problems found, 3 underlined', page.locator('#pc-layer .pc-hl').count() == 3, page.locator('#pc-layer .pc-hl').count())
  page.screenshot(path=f'{OUT}/4b-noisecap.png')

  # 5. Buried question → Tab moves it last
  page.keyboard.press('Control+a'); page.keyboard.press('Backspace')
  notes = 'notes from the lab meeting about the analyzer rollout and staffing for the night shift. ' * 6
  page.keyboard.insert_text('can you pull out the action items? ' + notes.strip())
  page.wait_for_timeout(int(0.5*1000))
  caret_into(page, 'pull out')
  page.wait_for_timeout(int(0.4*1000))
  check('buried-question card shows', page.locator('#pc-card').is_visible() and 'Move this sentence' in page.locator('#pc-card').inner_text())
  page.screenshot(path=f'{OUT}/4-buried.png')
  page.keyboard.press('Tab')
  page.wait_for_timeout(int(0.4*1000))
  t = editor_text(page)
  check('Tab moved the question to the end', t.endswith('can you pull out the action items?') and t.startswith('notes from'), t[:60] + ' … ' + t[-45:])
  check('still nothing sent', page.evaluate('window.__sent.length') == 0)

  # 6. Esc dismisses
  page.keyboard.press('Control+a'); page.keyboard.press('Backspace')
  page.keyboard.type('use the latter', delay=30)
  page.wait_for_timeout(int(0.4*1000))
  check('card shows for "the latter"', page.locator('#pc-card').is_visible())
  page.keyboard.press('Escape')
  page.wait_for_timeout(int(0.3*1000))
  check('Esc dismisses it', not page.locator('#pc-card').is_visible() and page.locator('#pc-layer .pc-hl').count() == 0)

  # 7. Enter is untouched: the page's own send still works, and stats record it
  page.keyboard.press('End'); page.keyboard.press('Enter')
  page.wait_for_timeout(int(0.6*1000))
  check('Enter still sends normally (extension never blocks it)', page.evaluate('window.__sent') == ['use the latter'], page.evaluate('window.__sent'))
  stats = sw.evaluate("chrome.storage.local.get('pcStats').then(s=>s.pcStats)")
  check('send recorded in weekly stats', stats and sum(w['prompts'] for w in stats['weeks'].values()) == 1, stats)

  # 7b. Likes and redos get logged against the prompt that produced the reply
  page.wait_for_timeout(1200)  # hearts get added on the next tick
  reply = page.locator('[data-testid=assistant-message]').nth(page.locator('[data-testid=assistant-message]').count() - 1)
  check('private tanzanite like added next to the reply', reply.locator('.pc-heart').count() == 1)
  reply.locator('[aria-label="Good response"]').click()
  reply.locator('.pc-heart').click()
  page.wait_for_timeout(250)
  check('liking sparkles (tanzanite)', page.locator('.pc-sparkles .pc-sparkle').count() >= 8)
  page.screenshot(path=f'{OUT}/6b-sparkle.png')
  page.wait_for_timeout(1100)
  check('sparkles clean themselves up', page.locator('.pc-sparkles').count() == 0)
  check('tanzanite fills in when clicked', reply.locator('.pc-heart').get_attribute('aria-pressed') == 'true')
  page.screenshot(path=f'{OUT}/6-likes.png')
  ed.click(); page.keyboard.type('no, I meant the 2-2s rule', delay=20); page.keyboard.press('Enter')
  page.wait_for_timeout(800)
  log = sw.evaluate("chrome.storage.local.get('pcLog').then(s=>s.pcLog)")
  first = log[-2] if log else {}
  check('Good click, heart, and "no, I meant…" redo all logged on the right prompt',
        len(log) == 4 and first.get('outcome', {}).get('good') and first['outcome'].get('heart') and first['outcome'].get('redo') and first.get('followed'),
        json.dumps([{k: r[k] for k in ('factors', 'outcome')} for r in (log or [])]))
  check('each record carries profile, cost, and what the coach showed',
        all(k in first for k in ('profile', 'tokensSent', 'fullness', 'shown', 'accepted', 'dismissed', 'kw', 'signals')) and first['profile'] == 'cost',
        {k: first.get(k) for k in ('profile', 'tokensSent', 'fullness', 'shown', 'dismissed')})
  check('Good-response click still worked normally on the page', reply.locator('[aria-label="Good response"]').get_attribute('aria-pressed') == 'true')

  # 8. Daily cap hard stop
  sw.evaluate("chrome.storage.local.get('pcSettings').then(s=>chrome.storage.local.set({pcSettings:{...s.pcSettings, dailyCap:0}}))")
  page.wait_for_timeout(int(0.5*1000))
  n = len(model_calls)
  ed.click(); page.keyboard.type('now redo it again please', delay=20)
  page.wait_for_timeout(int(2.8*1000))
  check('daily cap blocks further model calls', len(model_calls) == n and 'cap' in page.locator('#pc-bar').inner_text(), page.locator('#pc-bar').inner_text().replace('\n', ' | '))
  page.screenshot(path=f'{OUT}/5-cap.png')
  # 8b. Quiet: chosen with the keyboard on the bar's dropdown
  def pick(letter):
    page.focus('.pc-profile'); page.keyboard.press(letter); page.wait_for_timeout(500)
  def records():
    return sw.evaluate("chrome.storage.local.get('pcLog').then(s=>s.pcLog)")
  pick('q')
  pc = sw.evaluate("chrome.storage.local.get('pcProfiles').then(s=>s.pcProfiles)")
  check('Quiet picked from the bar is saved for this chat', pc['byChat'].get(CONV) == '__quiet', pc['byChat'])
  ed.click(); page.keyboard.press('Control+a'); page.keyboard.press('Backspace')
  page.keyboard.type('use the latter', delay=20); page.wait_for_timeout(500)
  check('Quiet: no underlines, compact bar says so', page.locator('#pc-layer .pc-hl').count() == 0 and 'Carat: quiet (still learning)' in page.locator('#pc-bar').inner_text())
  page.screenshot(path=f'{OUT}/8-quiet.png')
  n0 = len(records()); page.keyboard.press('End'); page.keyboard.press('Enter'); page.wait_for_timeout(800)
  r = records()
  check('Quiet still logs the prompt (mode quiet, signal detected)', len(r) == n0 + 1 and r[-1]['mode'] == 'quiet' and 'vague' in r[-1]['factors'], r[-1].get('mode'))

  # 8c. Off: nothing read, nothing logged
  pick('o')
  reads_before = len(conv_reads); n1 = len(records())
  ed.click(); page.keyboard.type('use the other one', delay=20); page.wait_for_timeout(400)
  check('Off: compact bar, no underlines', 'Carat: off (nothing logged)' in page.locator('#pc-bar').inner_text() and page.locator('#pc-layer .pc-hl').count() == 0)
  page.screenshot(path=f'{OUT}/9-off.png')
  page.keyboard.press('End'); page.keyboard.press('Enter'); page.wait_for_timeout(5500)  # past the 4s thread refetch
  check('Off: the send is not logged', len(records()) == n1)
  check('Off: the thread is not read after the send', len(conv_reads) == reads_before, f'{len(conv_reads) - reads_before} reads')
  check('Off: hearts removed', page.locator('.pc-heart').count() == 0)

  # 8d. Random quiet check at 100% (for the test): coached profile, but this prompt is left uncoached
  sw.evaluate("chrome.storage.local.get('pcSettings').then(s=>chrome.storage.local.set({pcSettings:{...s.pcSettings, randomQuietPct:100}}))")
  pick('b')  # Balanced
  page.wait_for_timeout(300)
  ed.click(); page.keyboard.type('use the latter', delay=20); page.wait_for_timeout(500)
  check('random check: shows as quiet for this prompt', 'random check' in page.locator('#pc-bar').inner_text() and page.locator('#pc-layer .pc-hl').count() == 0)
  n2 = len(records()); page.keyboard.press('End'); page.keyboard.press('Enter'); page.wait_for_timeout(800)
  r = records()
  check('random check is logged as quiet-random', len(r) == n2 + 1 and r[-1]['mode'] == 'quiet-random', r[-1].get('mode'))
  sw.evaluate("chrome.storage.local.get('pcSettings').then(s=>chrome.storage.local.set({pcSettings:{...s.pcSettings, randomQuietPct:0}}))")
  page.wait_for_timeout(300)
  ed.click(); page.keyboard.type('use the latter', delay=20); page.wait_for_timeout(500)
  check('back to coached at 0%: underline shows again', page.locator('#pc-layer .pc-hl').count() >= 1)

  # 8e. Treasure: 4 sends (coached, coached, quiet, random-quiet) + 1 like = 5 gems; the Off send earns none
  tr = sw.evaluate("chrome.storage.local.get('pcTreasure').then(s=>s.pcTreasure)")
  full = tr['chests'][0]['gems'] if tr and tr['chests'] else []
  check('treasure: 5 gems earned (Off earned none) and the full chest closed onto the shelf',
        tr and len(tr['chests']) == 1 and len(full) == 5 and len(tr['gems']) == 0, {'chests': len(tr['chests']) if tr else None, 'inChest': len(tr['gems']) if tr else None})
  check('treasure: Good + gem like on the same reply gave exactly one tanzanite', sum(1 for g in full if g['type'] == 'tanzanite') == 1)
  check('treasure: chest shows on the bar', page.locator('.pc-chestbtn').count() == 1)

  # 10. Weird model answers, on screen
  sw.evaluate("chrome.storage.local.get('pcSettings').then(s=>chrome.storage.local.set({pcSettings:{...s.pcSettings, dailyCap:150, randomQuietPct:0}}))")
  pick('b'); page.wait_for_timeout(300)
  def fresh(text):
    ed.click(); page.keyboard.press('Control+a'); page.keyboard.press('Backspace')
    page.keyboard.type(text, delay=10)
  def wait_model(n0):
    for _ in range(40):
      if len(model_calls) > n0: break
      page.wait_for_timeout(200)
    page.wait_for_timeout(600)
  API_MODE['mode'] = 'html'; n0 = len(model_calls)
  fresh('please fix it now for me'); wait_model(n0)
  card_html = ''
  for _ in range(25):   # wait for the model's answer to reach the card, not a fixed delay
    caret_into(page, 'it now'); page.wait_for_timeout(200)
    card_html = page.locator('#pc-card').inner_html() if page.locator('#pc-card').is_visible() else ''
    if '&lt;img' in card_html: break
  check('HTML from the model shows as plain text, never runs', '&lt;img' in card_html and '<img' not in card_html and '<script' not in card_html
        and page.evaluate('window.__pwned') is None, card_html[card_html.find('pc-why'):card_html.find('pc-why') + 300])
  page.screenshot(path=f'{OUT}/10-html-escaped.png')
  API_MODE['mode'] = 'error500'; n0 = len(model_calls)
  fresh('please fix it again for me'); wait_model(n0)
  bar_t = page.locator('#pc-bar').inner_text()
  check('API 500: calm status on the bar, raw server text never shown', 'API error 500' in bar_t and 'oops' not in bar_t, bar_t.replace('\n', ' | ')[:120])
  API_MODE['mode'] = 'garbage'; n0 = len(model_calls)
  fresh('please fix it once more'); wait_model(n0)
  check('nonsense reply: calm status, underlines from the rules still work', 'not readable' in page.locator('#pc-bar').inner_text() and page.locator('#pc-layer .pc-hl').count() >= 1)
  API_MODE['mode'] = 'normal'

  # 11. Multi-paragraph draft: underline sits on the right words on the second paragraph
  page.evaluate("""(() => { const v = window.__view, s = v.state, sc = s.schema;
    const doc = sc.node('doc', null, [sc.node('paragraph', null, [sc.text('here is the westgard chart data for level one controls')]),
                                       sc.node('paragraph', null, [sc.text('ok now use the latter please')])]);
    v.dispatch(s.tr.replaceWith(0, s.doc.content.size, doc.content)); })()""")
  page.wait_for_timeout(500)
  match = page.evaluate("""(() => {
    const ed = document.querySelector('[data-testid=chat-input]');
    const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const i = n.data.indexOf('the latter'); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 10);
      const a = r.getBoundingClientRect(); const hl = [...document.querySelectorAll('#pc-layer .pc-hl')].map(e => e.getBoundingClientRect());
      return hl.some(b => Math.abs(b.left - a.left) < 2 && Math.abs(b.top - a.top) < 2 && Math.abs(b.width - a.width) < 2); } }
    return false; })()""")
  check('multi-paragraph: underline lands exactly on "the latter" in paragraph 2', match)
  page.screenshot(path=f'{OUT}/11-multipara.png')

  # 12. Huge paste stays responsive
  ed.click(); page.keyboard.press('Control+a'); page.keyboard.press('Backspace')
  t0 = time.time()
  page.keyboard.insert_text(('Potluck notes: Friday, casserole, folding chairs, napkins. ' * 600) + ' which westgard rule fires on one control past three SD?')
  page.wait_for_timeout(300)
  dt = time.time() - t0
  check('30,000-character paste: flags appear and the page stays responsive', page.locator('#pc-layer .pc-hl').count() >= 1 and dt < 3, f'{dt:.2f}s')

  # 13. Switching to a chat whose data can't be read: falls back, says so, nothing breaks
  page.goto('https://claude.ai/chat/99999999-8888-7777-6666-555555555555'); page.wait_for_selector('[data-testid=chat-input]'); page.wait_for_timeout(1500)
  ed = page.locator('[data-testid=chat-input]')
  ed.click(); page.keyboard.type('use the latter', delay=10); page.wait_for_timeout(500)
  check('unreadable chat: falls back to visible messages (meter marked *), still underlines', '*' in page.locator('.pc-meter').inner_text() and page.locator('#pc-layer .pc-hl').count() >= 1,
        page.locator('.pc-meter').inner_text())

  # 14. New chat: pick a profile before the chat exists; it follows the chat once it has an address
  page.goto('https://claude.ai/new'); page.wait_for_selector('[data-testid=chat-input]'); page.wait_for_timeout(1000)
  ed = page.locator('[data-testid=chat-input]')
  pick('c'); page.wait_for_timeout(300)
  ed.click(); page.keyboard.type('what is a 2-2s rule violation', delay=10); page.keyboard.press('End'); page.keyboard.press('Enter')
  page.wait_for_timeout(400)
  NEWID = '12121212-3434-5656-7878-909090909090'
  page.evaluate(f"history.pushState(null, '', '/chat/{NEWID}')"); page.wait_for_timeout(2500)
  pc = sw.evaluate("chrome.storage.local.get(['pcProfiles','pcLog']).then(s=>s)")
  last = pc['pcLog'][-1]
  check('new chat: prompt logged under the new chat, profile choice carried over', last['conv'] == NEWID and pc['pcProfiles']['byChat'].get(NEWID) == 'cost', {'conv': last['conv'], 'byChat': pc['pcProfiles']['byChat'].get(NEWID)})

  # 15. New chat inside a Project set to Off: nothing read or logged from the very start
  P2 = 'abababab-0000-0000-0000-000000000000'
  sw.evaluate(f"chrome.storage.local.get('pcProfiles').then(s=>chrome.storage.local.set({{pcProfiles:{{...s.pcProfiles, byProject:{{...(s.pcProfiles.byProject||{{}}), '{P2}':'__off'}}}}}}))")
  reads0 = len(conv_reads); n_log = len(sw.evaluate("chrome.storage.local.get('pcLog').then(s=>s.pcLog)"))
  page.goto(f'https://claude.ai/project/{P2}'); page.wait_for_selector('[data-testid=chat-input]'); page.wait_for_timeout(1200)
  ed = page.locator('[data-testid=chat-input]')
  ed.click(); page.keyboard.type('use the latter', delay=10); page.wait_for_timeout(400)
  off_bar = page.locator('#pc-bar').inner_text()
  page.keyboard.press('End'); page.keyboard.press('Enter'); page.wait_for_timeout(1000)
  check('Project set to Off: Off from the first keystroke, nothing logged, nothing read', 'off (nothing logged)' in off_bar and len(conv_reads) == reads0
        and len(sw.evaluate("chrome.storage.local.get('pcLog').then(s=>s.pcLog)")) == n_log, off_bar.replace('\n', ' | ')[:80])

  # 16. Master switch off: the bar disappears entirely
  sw.evaluate("chrome.storage.local.get('pcSettings').then(s=>chrome.storage.local.set({pcSettings:{...s.pcSettings, enabled:false}}))")
  page.goto(f'https://claude.ai/chat/{CONV}'); page.wait_for_selector('[data-testid=chat-input]'); page.wait_for_timeout(1200)
  page.locator('[data-testid=chat-input]').click(); page.keyboard.type('use the latter', delay=10); page.wait_for_timeout(400)
  check('master switch off: no bar, no underlines', not page.locator('#pc-bar').is_visible() and page.locator('#pc-layer .pc-hl').count() == 0)
  sw.evaluate("chrome.storage.local.get('pcSettings').then(s=>chrome.storage.local.set({pcSettings:{...s.pcSettings, enabled:true}}))")

  # 17. Move the bar: drag, remember, put back, shrink to a gem
  page.goto(f'https://claude.ai/chat/{CONV}'); page.wait_for_selector('[data-testid=chat-input]'); page.wait_for_timeout(1500)
  page.locator('[data-testid=chat-input]').click(); page.wait_for_timeout(300)
  b0 = page.locator('#pc-bar').bounding_box(); g = page.locator('.pc-grip').bounding_box()
  page.mouse.move(g['x'] + g['width'] / 2, g['y'] + g['height'] / 2); page.mouse.down()
  page.mouse.move(g['x'] + g['width'] / 2 + 40, g['y'] + g['height'] / 2 - 80, steps=8); page.mouse.up(); page.wait_for_timeout(400)
  b1 = page.locator('#pc-bar').bounding_box()
  check('drag the grip: the bar moves', abs((b1['y'] - b0['y']) + 80) < 4 and abs((b1['x'] - b0['x']) - 40) < 4, (b0['x'], b0['y'], b1['x'], b1['y']))
  page.screenshot(path=f'{OUT}/17-moved.png')
  page.reload(); page.wait_for_selector('[data-testid=chat-input]'); page.wait_for_timeout(1500)
  page.locator('[data-testid=chat-input]').click(); page.wait_for_timeout(300)
  b2 = page.locator('#pc-bar').bounding_box()
  check('the bar remembers where you put it', abs(b2['y'] - b1['y']) < 6 and abs(b2['x'] - b1['x']) < 6, (b1['y'], b2['y']))
  page.locator('.pc-grip').dblclick(); page.wait_for_timeout(400)
  b3 = page.locator('#pc-bar').bounding_box()
  check('double-click the grip: back to its spot', abs(b3['y'] - b0['y']) < 6 and abs(b3['x'] - b0['x']) < 6)
  hb = page.locator('#host').bounding_box()
  check('the bar sits above the whole text box, not on its edge', b3['y'] + b3['height'] <= hb['y'] - 2, (b3['y'] + b3['height'], hb['y']))
  # Grab an empty spot on the bar (not a button or the dropdown) and drag
  spot = page.evaluate('''() => { const b = document.getElementById('pc-bar').getBoundingClientRect();
    for (let x = b.right - 8; x > b.left + 30; x -= 4) { const y = b.top + b.height / 2, el = document.elementFromPoint(x, y);
      if (el && el.closest('#pc-bar') && !el.closest('button, select, input, a, .pc-chip')) return [x, y]; } return null; }''')
  if spot:
    page.mouse.move(*spot); page.mouse.down(); page.mouse.move(spot[0] - 30, spot[1] - 60, steps=8); page.mouse.up(); page.wait_for_timeout(400)
  b4 = page.locator('#pc-bar').bounding_box()
  check('drag from an empty spot on the bar: it moves (even though the page swallows mouse-downs)', spot and abs((b4['y'] - b3['y']) + 60) < 4 and abs((b4['x'] - b3['x']) + 30) < 4, (spot, b3['y'], b4['y']))
  page.mouse.dblclick(spot[0] - 30, spot[1] - 60); page.wait_for_timeout(400)
  b3 = page.locator('#pc-bar').bounding_box()
  check('double-click an empty spot: back to its spot', abs(b3['y'] - b0['y']) < 6 and abs(b3['x'] - b0['x']) < 6)
  # A page with no chat box (or only a hidden/tiny editor) must not show a squashed bar
  page.evaluate("document.getElementById('host').style.display='none'"); page.wait_for_timeout(1200)
  check('no visible chat box: the bar hides', not page.locator('#pc-bar').is_visible())
  page.evaluate("const t=document.createElement('div'); t.id='tiny'; t.className='ProseMirror'; t.contentEditable='true'; t.style.cssText='width:90px;height:20px;position:fixed;left:10px;top:10px'; document.body.appendChild(t)")
  page.wait_for_timeout(1200)
  check('only a tiny editor on the page: the bar stays hidden', not page.locator('#pc-bar').is_visible())
  page.evaluate("document.getElementById('tiny').remove(); document.getElementById('host').style.display=''"); page.wait_for_timeout(1200)
  b5 = page.locator('#pc-bar').bounding_box()
  check('chat box back: the bar comes back at full width', page.locator('#pc-bar').is_visible() and b5 and abs(b5['width'] - b3['width']) < 4, (b5, b3['width']))
  w_full = b3['width']
  page.locator('.pc-min').click(); page.wait_for_timeout(400)
  mini = page.locator('#pc-bar').bounding_box()
  check('minimize: the bar shrinks to a gem', mini['width'] < 140 and page.locator('.pc-expand').count() == 1, mini['width'])
  page.screenshot(path=f'{OUT}/17-mini.png')
  page.locator('.pc-expand').click(); page.wait_for_timeout(400)
  check('click the gem: the full bar is back', page.locator('#pc-bar').bounding_box()['width'] > w_full - 5 and page.locator('.pc-profile').count() == 1)
  page.locator('[data-testid=chat-input]').click(); page.keyboard.type('use the latter', delay=10); page.wait_for_timeout(400)
  check('underlines still work after moving things around', page.locator('#pc-layer .pc-hl').count() >= 1)

  # 9. Settings page renders the report and profile sliders
  ext_id = sw.url.split('/')[2]
  op = ctx.new_page()
  op.goto(f'chrome-extension://{ext_id}/options.html')
  op.wait_for_timeout(800)
  check('settings page shows bucket summary, signals table, and 3 profiles with sliders',
        'prompts tracked' in op.locator('#summary').inner_text() and op.locator('#signals table tr').count() == 7 and 'Quiet (random check)' in op.locator('#bymode').inner_text() and op.locator('.prof').count() == 3 and op.locator('#treasure .hoard .heap').count() == 1 and 'Guarding 1 heap' in op.locator('.dragonname').inner_text() and 'Sparkle-Butt' not in op.locator('.dragonname').inner_text() and op.evaluate("getComputedStyle(document.getElementById('summary')).backgroundColor") == 'rgb(255, 255, 255)' and op.locator('#treasure .dragon').count() == 1,
        op.locator('#summary').inner_text()[:80])
  # Dragon banner: her name flies on a flag above her (only there), follows typing, and the default is never saved as a choice
  flag = op.locator('#treasure .banner .b-name'); dbox = op.locator('#treasure .dragon').bounding_box(); fbox = op.locator('#treasure .banner .b-cloth').bounding_box()
  check('banner: flies the default name above the dragon', flag.text_content() == 'Sparkle-Butt' and fbox['y'] + fbox['height'] <= dbox['y'] + 4, (flag.text_content(), fbox['y'] + fbox['height'], dbox['y']))
  tb = flag.bounding_box()
  check('banner: the cloth is sized to fit the name', tb['x'] >= fbox['x'] and tb['x'] + tb['width'] <= fbox['x'] + fbox['width'], (tb, fbox))
  check('name field shows the default name itself, not a blank box', op.input_value('#dragonName') == 'Sparkle-Butt')
  op.fill('#dragonName', 'Ember'); op.locator('#dragonName').dispatch_event('input')
  check('banner: follows the name as you type, and the name shows in one place only', flag.text_content() == 'Ember' and 'Ember' not in op.locator('.dragonname').inner_text())
  op.click('#save'); op.wait_for_timeout(300)
  check('banner: a name you choose is saved', sw.evaluate("chrome.storage.local.get('pcSettings').then(s=>s.pcSettings.dragonName)") == 'Ember')
  # An early copy saved the old default "Tanzy" by accident: it counts as no name chosen
  sw.evaluate("chrome.storage.local.get('pcSettings').then(s=>chrome.storage.local.set({pcSettings:{...s.pcSettings, dragonName:'Tanzy'}}))")
  op.reload(); op.wait_for_timeout(800)
  flag = op.locator('#treasure .banner .b-name')
  check('an old accidental "Tanzy" shows as Sparkle-Butt in the field and on the banner', op.input_value('#dragonName') == 'Sparkle-Butt' and flag.text_content() == 'Sparkle-Butt', (op.input_value('#dragonName'), flag.text_content()))
  op.fill('#dragonName', 'Sparkle-Butt'); op.click('#save'); op.wait_for_timeout(300)
  check('banner: the default name is saved as blank, not as a choice', sw.evaluate("chrome.storage.local.get('pcSettings').then(s=>s.pcSettings.dragonName)") == '')
  op.locator('#treasure').scroll_into_view_if_needed(); op.wait_for_timeout(200)
  op.locator('#treasure').screenshot(path=f'{OUT}/18-banner.png')
  # Backup: export has no API key; import replaces data after a second click
  with op.expect_download() as dl:
    op.click('#exportBtn')
  backup = json.load(open(dl.value.path()))
  check('export: has treasure + log, never the API key', 'pcTreasure' in backup['data'] and 'pcLog' in backup['data'] and 'pcApiKey' not in backup['data'] and 'sk-ant' not in json.dumps(backup))
  backup['data']['pcTreasure']['gems'] = [{'type': 'vague', 'size': 1, 't': 1}] * 7
  backup['data']['pcApiKey'] = 'sk-ant-should-never-import'
  bpath = os.path.join(OUT, 'edited-backup.json'); json.dump(backup, open(bpath, 'w'))
  op.set_input_files('#importFile', bpath)
  op.wait_for_timeout(300)
  check('import: asks for a second click first (nothing changed yet)', 'Click again' in op.locator('#importBtn').inner_text() and len(sw.evaluate("chrome.storage.local.get('pcTreasure').then(s=>s.pcTreasure.gems)")) != 7)
  op.click('#importBtn'); op.wait_for_timeout(400)
  after = sw.evaluate("chrome.storage.local.get(['pcTreasure','pcApiKey']).then(s=>s)")
  check('import: replaced treasure, ignored the smuggled API key', len(after['pcTreasure']['gems']) == 7 and after['pcApiKey'] == 'sk-ant-test-temp')
  op.set_viewport_size({'width': 1000, 'height': 1500})
  op.screenshot(path=f'{OUT}/7-settings.png', full_page=True)
  op.close()
  page.wait_for_timeout(int(0.5*1000))
  page.close(); ctx.close()

ok = sum(1 for r in results if r[1])
print(f'\n{ok}/{len(results)} passed')
