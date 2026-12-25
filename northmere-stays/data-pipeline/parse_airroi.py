#!/usr/bin/env python3
# Parse AirROI market pages (raw/airroi_*.txt) into inputs/airroi_markets.json. Run from data-pipeline/raw/.
import re,json,glob,os
def num(s): return float(s.replace(',','').replace('CA$','').replace('%','').replace('+','').strip())
out={}
for f in sorted(glob.glob('airroi_*.txt')):
    m=f[7:-4]; t=open(f).read(); L=[x.strip() for x in t.split('\n')]
    d={'market':m}
    g=lambda p: (re.search(p,t,re.S) or [None,None])
    x=re.search(r'Avg\. annual revenue CA\$([\d,]+) ([+-−]?[\d.]+)% on the year before',t); 
    if x: d['avg_annual_revenue']=num(x.group(1)); d['yoy_revenue_pct']=num(x.group(2).replace('−','-'))
    x=re.search(r'Occupancy rate ([\d.]+)%',t); d['occupancy']=num(x.group(1))/100 if x else None
    x=re.search(r'Avg\. daily rate \(ADR\) CA\$([\d,]+)',t); d['adr']=num(x.group(1)) if x else None
    x=re.search(r'With ([\d,]+) active listings',t); d['active_listings']=num(x.group(1)) if x else None
    x=re.search(r'average revenue (rose|fell) ([\d.]+)% while the number of active listings (grew|fell|shrank|dropped) ([\d.]+)%',t)
    if x:
        d['yoy_revenue_pct2']=num(x.group(2))*(1 if x.group(1)=='rose' else -1)
        d['listings_growth_pct']=num(x.group(4))*(1 if x.group(3)=='grew' else -1)
    # percentiles: revenue (monthly), occupancy, adr, revpar in order of appearance
    tops=re.findall(r'\(top 10%\) (?:earn|are booked|charge) (?:CA\$)?([\d,]+)%?',t)
    t25=re.findall(r'\(top 25%\) (?:earn|fill|charge) (?:CA\$)?([\d,]+)%?',t)
    med=re.findall(r'Typical properties \(median\) (?:earn about|fill about|charge about) (?:CA\$)?([\d,]+)%?',t)
    keys=['rev_month','occ','adr','revpar']
    d['pct']={k:{'p50':num(med[i]) if i<len(med) else None,'p75':num(t25[i]) if i<len(t25) else None,'p90':num(tops[i]) if i<len(tops) else None} for i,k in enumerate(keys)}
    for k in ('occ',):
        for q in d['pct'][k]:
            if d['pct'][k][q] is not None: d['pct'][k][q]/=100
    # calendar month revenue
    cal={}
    for mon in ['January','February','March','April','May','June','July','August','September','October','November','December']:
        for i,l in enumerate(L):
            if l==mon and i+2<len(L) and 'season' in L[i+1].lower() and L[i+2].startswith('CA$'):
                cal[mon[:3]]=num(L[i+2]); break
            if l==mon and i+1<len(L) and L[i+1].startswith('CA$') and i>0 and ('Revenue per listing' in ' '.join(L[max(0,i-30):i])):
                cal[mon[:3]]=num(L[i+1]); break
    d['calendar_month_revenue']=cal
    # monthly table last 12 months
    mt=re.findall(r'(\w{3} 20\d\d)\s+CA\$([\d,]+)\s+([\d.]+)%\s+CA\$([\d,]+)\s+CA\$([\d,]+)',t)
    d['monthly']=[{'month':a,'revenue':num(b),'occ':num(c)/100,'adr':num(e),'revpar':num(f_)} for a,b,c,e,f_ in mt][:12]
    # season table
    st=re.findall(r'(High|Shoulder|Low) season ([A-Za-z–\- ,]+?)\s*\n\s*CA\$([\d,]+)\s*\n\s*([\d.]+)%\s*\n\s*CA\$([\d,]+)',t)
    d['seasons']=[{'season':a,'months':b.strip(),'rev_month':num(c),'occ':num(e)/100,'adr':num(f_)} for a,b,c,e,f_ in st]
    # bedroom table
    beds={}
    i0=next((i for i,l in enumerate(L) if l.startswith('What Each Home Size Earns')),None)
    if i0:
        seg=L[i0:i0+120]
        for lab in ['Studio','1 bedroom','2 bedrooms','3 bedrooms','4 bedrooms','5+ bedrooms']:
            try:
                j=seg.index(lab)
                vals=seg[j+1:j+6]
                beds[lab]={'listings':num(vals[0]),'median_rev':num(vals[1]),'avg_rev':num(vals[2]),'adr':num(vals[3]),'occ':num(vals[4])/100}
            except Exception as e: pass
    d['bedrooms']=beds
    # property type mix
    pt={}
    i0=next((i for i,l in enumerate(L) if l=='Property type' and L[i+1].startswith('Share')),None)
    if i0:
        seg=L[i0+3:i0+30]
        for j in range(0,len(seg)-2,3):
            if seg[j+1].endswith('%'):
                pt[seg[j]]={'share':num(seg[j+1])/100,'listings':num(seg[j+2])}
            else: break
    d['property_types']=pt
    out[m]=d
# keep the last good data for any market not in this download (see refresh.sh)
P='../inputs/airroi_markets.json'
if os.path.exists(P):
    old=json.load(open(P))
    # a market whose listing count jumped 3x has been merged into a region: its page no longer describes it
    for m in list(out):
        a,b=out[m].get('active_listings'),old.get(m,{}).get('active_listings')
        if a and b and not (b/3 < a < b*3): print('SKIPPED',m,'listings',b,'->',a); del out[m]
    out={**old,**out}
json.dump(out,open(P,'w'),indent=1)
for m,d in out.items():
    print(m, d.get('avg_annual_revenue'), d.get('yoy_revenue_pct'), d.get('listings_growth_pct'), d.get('occupancy'), d.get('adr'), 'pct', d['pct']['rev_month'], 'cal', len(d['calendar_month_revenue']), 'mon', len(d['monthly']), 'beds', list(d['bedrooms'].keys()), 'pt', {k:v['share'] for k,v in d['property_types'].items()})
