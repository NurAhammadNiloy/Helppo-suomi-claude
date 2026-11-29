"""Fix textbook page heights from a WebKit measurement (scripts/measure-pages.mjs output).
Grows pages to fit (+margin); splits pages that would exceed 2400 at a block boundary into `<pageId>-b`.
Never shrinks pages and never moves blocks on pages that fit (keeps any existing ink anchors stable)."""
import json, math, sys
RESERVE, MARGIN, MAX = 34, 60, 2400  # margin covers font differences between WebKit builds and iPad
m = json.load(open(sys.argv[1], encoding='utf8'))
rnd = lambda x: int(math.ceil(x / 50.0) * 50)
changed = 0
for lid, pages in m.items():
    path = f'content/lessons/{lid}.json'
    lesson = json.load(open(path, encoding='utf8'))
    by_id = {p['id']: p for p in lesson['pages']}
    new_pages = []
    for p in lesson['pages']:
        meas = next((x for x in pages if x['pageId'] == p['id']), None)
        new_pages.append(p)
        if not meas or meas['contentHeight'] + RESERVE <= p['height']:
            continue
        need = rnd(meas['contentHeight'] + RESERVE + MARGIN)
        if need <= MAX:
            p['height'] = need; changed += 1; continue
        blocks = meas['blocks']; top0 = blocks[0]['top'] if blocks else 0
        tail_pad = meas['contentHeight'] - blocks[-1]['bottom']
        cut = max(i for i, b in enumerate(blocks) if b['bottom'] + tail_pad + RESERVE + MARGIN <= MAX - 50)
        keep_ids = {b['id'] for b in blocks[:cut + 1]}
        moved = [b for b in p['blocks'] if b['id'] not in keep_ids]
        p['blocks'] = [b for b in p['blocks'] if b['id'] in keep_ids]
        p['height'] = rnd(blocks[cut]['bottom'] + tail_pad + RESERVE + MARGIN)
        rest = blocks[-1]['bottom'] - blocks[cut + 1]['top'] + top0 + tail_pad
        new_pages.append({**{k: v for k, v in p.items() if k != 'blocks'}, 'id': p['id'] + '-b', 'revision': 1,
                          'height': max(600, min(MAX, rnd(rest + RESERVE + MARGIN + 40))), 'blocks': moved})
        p['revision'] += 1; changed += 1
        print(f'split {p["id"]}: {len(p["blocks"])} + {len(moved)} blocks')
    lesson['pages'] = new_pages
    json.dump(lesson, open(path, 'w', encoding='utf8'), ensure_ascii=False, indent=2)
print('pages changed', changed)
