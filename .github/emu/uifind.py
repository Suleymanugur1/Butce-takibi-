# uiautomator dökümünde öğe bulur. uifind.py <xml> text <regex>  -> "x y" (ortası)
#                                  uifind.py <xml> class <ad>    -> "x1 y1 x2 y2"
import re, sys, xml.etree.ElementTree as ET
f, mode, q = sys.argv[1:4]
try:
    root = ET.parse(f).getroot()
except Exception:
    sys.exit(1)
for n in root.iter('node'):
    b = n.get('bounds') or ''
    m = re.match(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]', b)
    if not m:
        continue
    x1, y1, x2, y2 = map(int, m.groups())
    if x2 <= x1 or y2 <= y1:
        continue
    if mode == 'class' and n.get('class') == q:
        print(x1, y1, x2, y2); sys.exit(0)
    if mode == 'text' and any(re.search(q, n.get(k) or '', re.I) for k in ('text', 'content-desc', 'resource-id')):
        print((x1 + x2) // 2, (y1 + y2) // 2); sys.exit(0)
sys.exit(1)
