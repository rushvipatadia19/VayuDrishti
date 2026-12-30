// Run with Node 22+ from the app root, after npm ci. No secrets are printed.
import { createClient } from '@supabase/supabase-js'
const env=process.env
const url=new URL(env.NEXT_PUBLIC_SUPABASE_URL)
if(url.protocol!=='https:' || !url.hostname.endsWith('.supabase.co') || url.username || url.password || url.port || url.pathname!=='/' || url.search || url.hash) throw Error('Check hosted project URL')
if(!env.SUPABASE_SERVICE_ROLE_KEY) throw Error('Server key missing')
const ref=url.hostname.split('.')[0]
const db=createClient(url.origin,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{autoRefreshToken:false,persistSession:false}})
const apply=process.argv.includes('--apply')
if(apply && !process.argv.includes('--project='+ref)) throw Error('Check the project ref and pass --project='+ref)
const images=['image/jpeg','image/png','image/webp','application/pdf']
const specs=[[env.SUPABASE_EVIDENCE_BUCKET||'case-evidence',10485760],['officer-ids',5242880]]
if(specs[0][0]===specs[1][0]) throw Error('Separate buckets are required')
const {data:list,error}=await db.storage.listBuckets()
if(error)throw Error('Cannot list buckets. Verify project and server key. '+(error.statusCode||''))
console.log('Project',ref,apply?'create missing buckets':'dry run')
for(const [name,size] of specs){
 if(!list.some(b=>b.name===name)){
  console.log(name,'missing')
  if(!apply)continue
  const {error}=await db.storage.createBucket(name,{public:false,fileSizeLimit:size,allowedMimeTypes:images})
  if(error)throw Error('Creation failed for '+name+' '+(error.statusCode||''))
 }
 const {data:b,error}=await db.storage.getBucket(name)
 if(error||!b||b.public!==false)throw Error(name+' must be private. Review existing access in dashboard.')
 console.log(name,'private',b.file_size_limit,b.allowed_mime_types)
 if(Number(b.file_size_limit)!==size || !Array.isArray(b.allowed_mime_types)||images.some(t=>!b.allowed_mime_types.includes(t))||b.allowed_mime_types.some(t=>!images.includes(t))){
  console.warn('Review limits and MIME types in dashboard. Existing settings have not been changed.')
  process.exitCode=1
 }
}
