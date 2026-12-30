// Pure helpers. Supply comparable, authorized records and a versioned policy, never the entire public dataset.
type Point={lat:number,lng:number}
type Observation={id:string,category:string,observedAt:string,point:Point|null,tags:string[],closedAt:string|null}
type MatchPolicy={radiusM:number,duplicateHours:number,recurrenceDays:number,minOverlap:number}
function valid(p:Point){return Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180}
export function distanceM(a:Point,b:Point){
 if(!valid(a)||!valid(b)) throw Error('Invalid coordinates')
 const k=Math.PI/180
 const h=Math.sin((b.lat-a.lat)*k/2)**2+Math.cos(a.lat*k)*Math.cos(b.lat*k)*Math.sin((b.lng-a.lng)*k/2)**2
 return 12742000*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))))
}
export function suggestLink(next:Observation,prior:Observation,policy:MatchPolicy){
 if(![policy.radiusM,policy.duplicateHours,policy.recurrenceDays,policy.minOverlap].every(x=>Number.isFinite(x)&&x>0)||policy.minOverlap>1)throw Error('Invalid match policy')
 if(next.id===prior.id||next.category!==prior.category||!next.point||!prior.point)return null
 const metres=distanceM(next.point,prior.point)
 const t=Date.parse(next.observedAt),before=Date.parse(prior.observedAt)
 const hours=(t-before)/3600000
 if(!Number.isFinite(hours)||hours<0||metres>policy.radiusM)return null
 const tags=(a:string[])=>new Set(a.map(s=>s.normalize('NFKC').toLowerCase().trim()).filter(Boolean))
 const a=tags(next.tags),b=tags(prior.tags),shared=[...a].filter(x=>b.has(x))
 if(!shared.length)return null
 const overlap=shared.length/new Set([...a,...b]).size
 if(overlap<policy.minOverlap)return null
 const end=prior.closedAt===null?null:Date.parse(prior.closedAt)
 if(end!==null&&(!Number.isFinite(end)||end<before))return null
 const kind=end!==null&&end<t ? ((t-end)/86400000<=policy.recurrenceDays?'recurrence':null) :
   hours<=policy.duplicateHours?'duplicate':null
 return kind?{kind,metres,hours,shared,overlap}:null
}
type Sample={series:string,at:string,value:number,verified:boolean}
// series = canonical station/instrument + metric + unit + aggregation period + cadence.
// Require exact matching offsets in two equal-duration periods around the intervention.
export function comparePeriods(rows:Sample[],series:string,actionTime:string,cadenceMs:number,bins:number,minCoverage:number){
 const t=Date.parse(actionTime),width=bins*cadenceMs
 if(!Number.isFinite(t)||!Number.isSafeInteger(bins)||bins<1||!Number.isSafeInteger(cadenceMs)||cadenceMs<=0||!(minCoverage>0&&minCoverage<=1))throw Error('Invalid window')
 const buckets=new Map<number,Map<number,number>>()
 for(const r of rows){
  const ms=Date.parse(r.at)
  if(r.series!==series||!r.verified||!Number.isFinite(r.value)||!(ms>=t-width&&ms<t+width))continue
  const key=Math.floor((ms-t)/cadenceMs)
  const values=buckets.get(key)??new Map<number,number>()
  if(values.has(ms)&&values.get(ms)!==r.value)return {available:false as const,reason:'conflicting samples'}
  values.set(ms,r.value);buckets.set(key,values)
 }
 const mean=(list:number[])=>list.reduce((s,x)=>s+x,0)/list.length
 const before:number[]=[],after:number[]=[]
 for(const [i,b] of buckets){
  if(i>=0)continue
  const a=buckets.get(i+bins)
  if(!a)continue
  before.push(mean([...b.values()]));after.push(mean([...a.values()]))
 }
 const coverage=before.length/bins
 if(coverage<minCoverage)return {available:false as const,reason:'insufficient matched periods',coverage}
 const baseline=mean(before),followUp=mean(after),delta=followUp-baseline
 return {available:true as const,baseline,followUp,delta,percentChange:baseline===0?null:100*delta/baseline,coverage,matched:before.length}
}
