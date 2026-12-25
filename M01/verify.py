"""Offline fixture checks. Python 3.9+, no packages required."""
from pathlib import Path
import csv,json
from datetime import datetime
p=Path(__file__).resolve().parent
def data(n):return json.loads((p/n).read_text(encoding='utf8'))
def rows(n):
 with (p/(n+'.csv')).open(encoding='utf8') as file:return list(csv.DictReader(file))
def merge(rows,key,extras):
 out={}
 for r in rows+[next(a for a in rows if a[key]==x) for x in extras]:
  assert out.setdefault(r[key],r)==r
 return list(out.values())
s=data('scenarios.json')
d=s['duplicate_replay']
ev=merge(rows('crossings'),'event_id',d['append_event_ids'])
rain=merge(rows('rainfall'),'reading_id',d['append_reading_ids'])
assert len(ev)==len(rows('crossings'))==d['expected_crossings']==71
assert len(rain)==len(rows('rainfall'))==8
assert all(e['site_id']=='KP01' and e['gate_id'] in ('A','B') and e['direction'] in ('IN','OUT') for e in ev)
def counts(q):
 a,b=map(datetime.fromisoformat,[q['start'],q['end']])
 return tuple(sum(a<=datetime.fromisoformat(e['occurred_at'])<b and e['direction']==direction and e['gate_id']==q.get('gate_id',e['gate_id']) for e in ev) for direction in ['IN','OUT'])
hrs=rows('expected_hourly');qs=rows('expected_gate_15min')
assert len(hrs)==8 and len(qs)==64
for q in hrs+qs:
 assert counts(q)==(int(q['entries']),int(q['exits']))
 assert sum(counts(q))==int(q['crossings'])
assert [counts(q) for q in qs[32:40]]==[(2,1),(0,1),(1,2),(1,0),(0,1),(1,1),(1,1),(0,1)]
assert [counts(q) for q in hrs]==[(2,1),(5,3),(8,4),(7,5),(6,8),(4,6),(3,4),(2,3)]
assert tuple(map(sum,zip(*(counts(q) for q in hrs))))==(37,34)
assert [float(r['rain_mm']) for r in rain]==[0,.5,2,4,6,3,1,.5]
assert all(r['start']==h['start'] and r['end']==h['end'] and r['rain_mm']==h['rain_mm'] for r,h in zip(rain,hrs))
gap=s['gauge_gap'];obs={r['start']:float(r['rain_mm']) for r in rain if r['reading_id'] not in gap['omit_reading_ids']}
assert sum(obs.values())==gap['observed_mm']==11 and obs.get(hrs[4]['start']) is None and obs[hrs[0]['start']]==0
o=s['offline']
def visible(q,t):return [float(q['rain_mm']),*counts(q)] if q['end']<=t else [None]*3
assert visible(hrs[5],o['as_of'])==o['expected_11'] and visible(hrs[5],data('site.json')['refreshed_at'])==o['after_refresh_11']
assert visible(hrs[4],o['as_of'])==[6,6,8]
f=data('parcel.geojson')['features'][0]
assert f['properties']['id']==5079129 and f['properties']['survey_area']==5000
assert all(g['properties']['simulated'] for g in data('simulated.geojson')['features'])
assert sum(float(r['rain_mm']) for r in rain)==d['expected_mm']==17
print('PASS | 8 hours, 64 gate intervals, 71 unique crossings, rain, replay, gap, offline recovery and parcel identity')
