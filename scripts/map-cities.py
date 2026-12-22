"""Build a coarse offline city index from GeoNames cities15000.zip (CC BY 4.0)."""
import sys, zipfile, unicodedata
from pathlib import Path

def key(name):
    return ''.join(c for c in unicodedata.normalize('NFKD',name.lower()) if not unicodedata.combining(c))

rows = {}
with zipfile.ZipFile(sys.argv[1]).open('cities15000.txt') as cities:
    for line in cities:
        fields=line.decode().split('\t')
        pop=int(fields[14])
        if pop<100000 and fields[7]!='PPLC':continue
        for label in set(map(key,fields[1:3])):
            coords=','.join(str(round(float(v),2)) for v in fields[4:6])
            rows.setdefault(label,[]).append((pop,coords))
# Omit ambiguous names instead of placing listings on the wrong continent.
Path('src/geo/cities.txt').write_text(''.join(f'{name}|{entries[0][1]}\n' for name,entries in sorted(rows.items()) if len(entries)==1))
