// Optional initial import from an actual official PIB release. No sample item is inserted.
// Node 22+, npm dependencies @supabase/supabase-js and cheerio, run in project root.
import {createClient} from '@supabase/supabase-js'
import {load} from 'cheerio'
const src=new URL(process.argv[2])
if(!['pib.gov.in','www.pib.gov.in'].includes(src.hostname)||src.protocol!=='https:'||src.port||src.username||src.password||!/^\/PressReleasePage\.aspx$/i.test(src.pathname)||!/^\d+$/.test(src.searchParams.get('PRID')||''))throw Error('Expected PIB HTTPS press release URL with PRID')
const response=await fetch(src,{redirect:'error',signal:AbortSignal.timeout(12000)})
if(!response.ok||!response.headers.get('content-type')?.includes('html'))throw Error('Official release unavailable')
const $=load(await response.text())
$('script,style,noscript').remove()
const clean=s=>s.replace(/\s+/g,' ').trim()
const text=clean($('body').text())
const title=clean($('.ReleaseHead, .releasehead, [id$="lblHeading"], h1, h2').toArray().map(e=>clean($(e).text())).find(t=>t.length>8&&t.length<600&&text.includes(t)&&/pollution|air quality|clean air|waste|water|noise|environment|sewage|CPCB|CAQM|river|smog|NCAP/i.test(t))||'')
const m=text.match(/Posted On\s*:\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\s+(\d{1,2}):(\d\d)\s*(AM|PM)/i)
if(!title||!m)throw Error('PIB markup or topic could not be verified. Inspect the real release or try another URL.')
const pad=x=>String(x).padStart(2,'0')
const month='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(m[2].slice(0,3).toLowerCase())+1
const hour=Number(m[4])%12+(m[6].toUpperCase()==='PM'?12:0)
const date=new Date(m[3]+'-'+pad(month)+'-'+pad(m[1])+'T'+pad(hour)+':'+m[5]+':00+05:30')
if(!Number.isFinite(date.getTime())||date>Date.now()||Number(m[4])<1||Number(m[4])>12||new Date(+date+19800000).getUTCDate()!==Number(m[1]))throw Error('Invalid publication date')
const row={source_url:src.href,source_name:'Press Information Bureau',title,category:'Government release',origin:'official_archive',published_at:date.toISOString(),retrieved_at:new Date().toISOString()}
console.log(row)
if(process.argv.includes('--apply')){
 const url=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL)
 if(url.protocol!=='https:'||!url.hostname.endsWith('.supabase.co')||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash||!process.argv.includes('--project='+url.hostname.split('.')[0]))throw Error('Confirm the correct hosted project with --project=PROJECT_REF')
 const db=createClient(url.origin,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}})
 const {error}=await db.from('vd_bulletins').upsert(row,{onConflict:'source_url'})
 if(error)throw Error('Check migration 008 and server key. '+error.code)
 console.log('Official item cached. The new /api/news route must read this table.')
}
