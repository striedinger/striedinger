"""Compare validated CLI workloads across two release binaries without weakening checks."""
import argparse,json,subprocess,time,statistics,tempfile,pathlib,platform,hashlib
parser=argparse.ArgumentParser()
parser.add_argument('--before',required=True)
parser.add_argument('--after',default='target/release/parity')
options=parser.parse_args()
binaries={'before':str(pathlib.Path(options.before).resolve()),'after':str(pathlib.Path(options.after).resolve())}
results={'method':'12 alternating fresh-process samples per version per workload; warm filesystem; no proof cache; shared cloud host','platform':platform.platform(),'binary_sha256':{key:hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest() for key,path in binaries.items()},'cases':{}}
with tempfile.TemporaryDirectory() as directory:
 p=pathlib.Path(directory);a=p/'original.ts';b=p/'candidate.ts'
 for name,left,right,domain in [('identity-four-parameters','const f=(a,b,c,d)=>(a+b)*(c-d);','const g=(w,x,y,z)=>(w+x)*(y-z);','number,number,number,number'),('bitwise','const f=(a,b)=>(a&b)|(a^b);','const g=(a,b)=>a|b;','number,number'),('counterexample','const f=(x)=>(x+1)-1;','const g=(x)=>x;','number')]:
  a.write_text(left);b.write_text(right);samples={key:[] for key in binaries}
  for trial in range(12):
   order=['before','after'] if trial%2==0 else ['after','before']
   for key in order:
    start=time.perf_counter();o=subprocess.run([binaries[key],'compare',str(a),str(b),'--domain',domain],capture_output=True,text=True,timeout=15);duration=(time.perf_counter()-start)*1000
    r=json.loads(o.stdout)
    expected='NOT_EQUIVALENT' if name=='counterexample' else 'SOLVER_VERIFIED'
    if r['status']!=expected or o.returncode != int(name=='counterexample'): raise RuntimeError(f"{key} {name} returned {r['status']}")
    samples[key].append({'ms':duration,'status':r['status'],'model':r['semantic_model']})
  results['cases'][name]={'samples':samples,'median_ms':{key:statistics.median(x['ms'] for x in sample) for key,sample in samples.items()}}
print(json.dumps(results,indent=2))
