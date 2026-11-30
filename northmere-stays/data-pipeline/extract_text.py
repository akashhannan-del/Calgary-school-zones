#!/usr/bin/env python3
# Turn a saved HTML page into plain text: python3 extract_text.py page.html page.txt
import re,sys,html as H
h=open(sys.argv[1]).read()
h=re.sub(r'<script.*?</script>|<style.*?</style>|<svg.*?</svg>',' ',h,flags=re.S)
t=re.sub(r'<(br|p|div|li|tr|h\d|section|td|th)[^>]*>','\n',h)
t=re.sub(r'<[^>]+>',' ',t); t=H.unescape(t)
t=re.sub(r'[ \t]+',' ',t); t=re.sub(r'\n\s*\n+','\n',t)
open(sys.argv[2],'w').write(t)
print(len(t))
