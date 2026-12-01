"""Repaginate every textbook page to the fixed book format (768 x 1086, A4 proportion).

Input: a WebKit measurement from scripts/measure-pages.mjs (needs `npx vite --port 5199` running):
    node scripts/measure-pages.mjs . m.json && python scripts/repaginate.py m.json

Rules
- Every page gets height = PAGE (1086). Pages are split only at block boundaries (never merged);
  a heading never ends a page (it moves to the next part with the block it introduces), and the parts of a
  split page are balanced (same part count as a greedy fill, fullest part minimised).
- The first part keeps the page id; further parts are `<id>-b`, `<id>-c`, ... (skipping ids that already exist).
- A page whose block list changed gets `revision + 1` (its old ink is then pinned with a notice, never moved);
  new parts start at revision 1. A page whose blocks are unchanged keeps its revision.
- Content budget per page (logical px, see src/ui/theme.css + src/reader/overflow.ts):
    inner padding-top 88 (running head) + blocks + last block margin 22 + padding-bottom 16 + FOOTER_RESERVE 34
  and a SAFETY margin for font-metric differences between Playwright WebKit and iPad Safari.
- Exception: a single block taller than one page keeps its own page with the smallest multiple of PAGE that fits
  (contract max 2400 -> at most 2 x 1086). The script prints every exception; the aim is none.
"""
import json, math, string, sys

PAGE = 1086
PAD_TOP, BLOCK_GAP, PAD_BOTTOM, FOOTER_RESERVE = 88, 22, 16, 34
SAFETY = 30
BUDGET = PAGE - PAD_TOP - BLOCK_GAP - PAD_BOTTOM - FOOTER_RESERVE - SAFETY  # max (bottom of last - top of first)

def balance(blocks, geo, k):
    """Same number of parts as the greedy split, but blocks spread evenly (minimise the fullest part) so the
    last part is not a lone block on an empty page. Parts never end with a heading. None if not possible."""
    if any(b['id'] not in geo for b in blocks):
        return None
    n = len(blocks)
    span = lambda i, j: geo[blocks[j - 1]['id']]['bottom'] - geo[blocks[i]['id']]['top']  # blocks[i:j]
    ok = lambda i, j: span(i, j) <= BUDGET and (j == n or blocks[j - 1]['type'] != 'heading')
    INF = float('inf')
    best = [[INF] * (n + 1) for _ in range(k + 1)]
    cut = [[0] * (n + 1) for _ in range(k + 1)]
    best[0][0] = 0
    for c in range(1, k + 1):
        for j in range(1, n + 1):
            for i in range(c - 1, j):
                if best[c - 1][i] < INF and ok(i, j):
                    v = max(best[c - 1][i], span(i, j))
                    if v < best[c][j]:
                        best[c][j], cut[c][j] = v, i
    if best[k][n] == INF:
        return None
    out, j = [], n
    for c in range(k, 0, -1):
        i = cut[c][j]
        out.insert(0, blocks[i:j])
        j = i
    return out


m = json.load(open(sys.argv[1], encoding='utf8'))
before = after = 0
exceptions = []
for lid, meas_pages in m.items():
    path = f'content/lessons/{lid}.json'
    raw = open(path, 'rb').read()
    eol = '\r\n' if b'\r\n' in raw else '\n'
    tail = raw.endswith(b'\n')
    lesson = json.loads(raw.decode('utf8'))
    taken = {p['id'] for p in lesson['pages']}
    new_pages = []
    for p in lesson['pages']:
        before += 1
        meas = next((x for x in meas_pages if x['pageId'] == p['id']), None)
        if not meas or not meas['blocks']:
            p['height'] = PAGE
            new_pages.append(p)
            continue
        geo = {b['id']: b for b in meas['blocks']}
        chunks, cur, top = [], [], None
        for blk in p['blocks']:
            g = geo.get(blk['id'])
            if g is None:  # not measured (should not happen): keep with the current chunk
                cur.append(blk)
                continue
            if cur and top is not None and g['bottom'] - top > BUDGET:
                # Keep headings with what follows them (no heading alone at the foot of a page).
                carry = []
                while len(cur) > 1 and cur[-1]['type'] == 'heading':
                    carry.insert(0, cur.pop())
                chunks.append(cur)
                cur = carry
                top = geo[carry[0]['id']]['top'] if carry and carry[0]['id'] in geo else None
            if top is None:
                top = g['top']
            cur.append(blk)
        if cur:
            chunks.append(cur)
        if len(chunks) > 1:
            chunks = balance(p['blocks'], geo, len(chunks)) or chunks
        orig_ids = [b['id'] for b in p['blocks']]
        letters = iter(string.ascii_lowercase[1:])
        for i, chunk in enumerate(chunks):
            gs = [geo[b['id']] for b in chunk if b['id'] in geo]
            span = (gs[-1]['bottom'] - gs[0]['top']) if gs else 0
            height = PAGE
            if span > BUDGET:
                height = min(2400, PAGE * math.ceil((span + PAGE - BUDGET) / PAGE))
                exceptions.append(f"{p['id']} part {i + 1}: block span {round(span)} px -> height {height}")
            if i == 0:
                changed = [b['id'] for b in chunk] != orig_ids
                part = {**p, 'blocks': chunk, 'height': height}
                if changed:
                    part['revision'] = p['revision'] + 1
            else:
                nid = p['id'] + '-' + next(letters)
                while nid in taken:
                    nid = p['id'] + '-' + next(letters)
                taken.add(nid)
                part = {**{k: v for k, v in p.items() if k != 'blocks'}, 'id': nid, 'revision': 1, 'height': height, 'blocks': chunk}
            new_pages.append(part)
    after += len(new_pages)
    lesson['pages'] = new_pages
    with open(path, 'w', encoding='utf8', newline=eol) as f:  # keep the file's line endings
        json.dump(lesson, f, ensure_ascii=False, indent=2)
        if tail:
            f.write('\n')
print(f'pages before {before}, after {after}; budget {BUDGET}px per page')
for e in exceptions:
    print('EXCEPTION', e)
