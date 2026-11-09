import {admin,fail,env} from './_shared.js';
export default async function handler(req,res){
 if(req.method!=='GET')return fail(res,405,'Method not allowed');
 if(req.headers.authorization!==`Bearer ${process.env.CRON_SECRET}`)return fail(res,401,'Unauthorized');
 try{
  const db=admin();const {data:profiles,error}=await db.from('alert_preferences').select('user_id,email,cities,categories,last_sent_at').eq('enabled',true).limit(1000);if(error)throw error;
  let sent=0,skipped=0;
  for(const p of profiles||[]){
   let q=db.from('permits').select('id,city,address,category,application_date,source_url').gte('scraped_at',p.last_sent_at||new Date(Date.now()-86400000).toISOString()).order('scraped_at',{ascending:false}).limit(30);
   if(p.cities?.length)q=q.in('city',p.cities);if(p.categories?.length)q=q.in('category',p.categories);
   const {data:leads,error:le}=await q;if(le){skipped++;continue;}if(!le?.length){skipped++;continue;}
   const html='<h2>New chrge leads</h2><ul>'+leads.map(x=>`<li>${escapeHtml(x.city)} — ${escapeHtml(x.address)} (${escapeHtml(x.category||'commercial')})</li>`).join('')+'</ul><p>Manage your alerts in chrge.</p>';
   const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{authorization:`Bearer ${env('RESEND_API_KEY')}`,'content-type':'application/json'},body:JSON.stringify({from:env('ALERT_FROM'),to:[p.email],subject:`chrge: ${leads.length} new permit leads`,html})});
   if(r.ok){await db.from('alert_preferences').update({last_sent_at:new Date().toISOString()}).eq('user_id',p.user_id);sent++;}else skipped++;
  }
  res.status(200).json({sent,skipped});
 }catch(e){console.error(e);fail(res,500,'Alerts failed');}
}
function escapeHtml(x){return String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
