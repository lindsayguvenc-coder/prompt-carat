import random
from playwright.sync_api import sync_playwright
import os
HERE=os.path.dirname(os.path.abspath(__file__))
EXT=os.path.abspath(os.path.join(HERE,'..','..','extension'))
random.seed(4)
types=['vague','buried','bolted','distractor','scrambled','lookalike']
gems=[{'type': random.choice(types) if random.random()>0.25 else 'tanzanite','size': 2 if random.random()<0.1 else 1,'t':1} for _ in range(34)]
chests=[{'closedAt':1764000000000,'gems':[{'type':random.choice(types+['tanzanite']),'size':1,'t':1} for _ in range(50)]},
        {'closedAt':1764500000000,'gems':[{'type':random.choice(types+['tanzanite']),'size':1,'t':1} for _ in range(50)]},
        {'closedAt':1764800000000,'gems':[{'type':random.choice(types+['tanzanite']),'size':2 if random.random()<.1 else 1,'t':1} for _ in range(50)]}]
import json
with sync_playwright() as p:
  ctx=p.chromium.launch_persistent_context(os.path.join(HERE,'.demo-profile'),headless=False,executable_path=os.environ.get('CHROME_PATH','/usr/bin/google-chrome'),
      args=[f'--disable-extensions-except={EXT}',f'--load-extension={EXT}'],viewport={'width':1000,'height':900})
  sw=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
  sw.evaluate(f"chrome.storage.local.set({{pcTreasure:{json.dumps({'gems':gems,'chests':chests})}}})")
  pg=ctx.new_page(); pg.goto(f"chrome-extension://{sw.url.split('/')[2]}/options.html"); pg.wait_for_timeout(800)
  pg.screenshot(path=os.path.join(HERE,'..','..','docs','treasure.png'),clip={'x':0,'y':0,'width':1000,'height':520})
  ctx.close()
