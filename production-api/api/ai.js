import {admin,session,fail,cors,env} from './_shared.js';
const modes={pitch:'Write a grounded outreach pitch and actionable needs for this commercial permit. Never invent names or contacts.',rank:'Evaluate how well the opportunity matches the company and explain strengths, blockers, and uncertainty.',bidpack:'Analyze only supplied tender text. Return requirements, compliance risks, deadlines and evidence quotes. Never fabricate a page reference.'};
export default async function handler(req,res){
 if(cors(req,res))return;
 if(req.method!=='POST')return fail(res,405,'Method not allowed');
 try{
  const user=await session(req);if(!user)return fail(res,401,'Sign in required');
  const {mode,record,company,tenderText}=req.body||{};
  if(!modes[mode])return fail(res,400,'Invalid AI mode');
  if(JSON.stringify(req.body||{}).length>180000)return fail(res,413,'Input too large');
  const db=admin();
  const today=new Date().toISOString().slice(0,10);
  const {data:usage,error:ue}=await db.from('ai_usage').select('requests').eq('user_id',user.id).eq('day',today).eq('mode',mode).maybeSingle();if(ue)throw ue;
  // Prototype safeguard; for production use an atomic database quota RPC to avoid concurrent requests bypassing this check.
  if((usage?.requests||0)>=10)return fail(res,429,'Daily preview limit reached');
  const content=JSON.stringify({record,company,tenderText:typeof tenderText==='string'?tenderText.slice(0,120000):undefined});
  const response=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':env('ANTHROPIC_API_KEY'),'anthropic-version':'2023-06-01'},body:JSON.stringify({model:process.env.ANTHROPIC_MODEL||'claude-sonnet-4-5',max_tokens:1600,system:modes[mode]+' Distinguish source facts from inferences. Return concise JSON with keys summary, recommendations, risks, and evidence.',messages:[{role:'user',content}]})});
  const result=await response.json();if(!response.ok){console.error('AI provider error',response.status);return fail(res,502,'AI provider unavailable');}
  await db.from('ai_usage').upsert({user_id:user.id,day:today,mode,requests:(usage?.requests||0)+1,input_tokens:result.usage?.input_tokens||0,output_tokens:result.usage?.output_tokens||0},{onConflict:'user_id,day,mode'});
  res.status(200).json({text:(result.content||[]).filter(x=>x.type==='text').map(x=>x.text).join(''),usage:result.usage});
 }catch(e){console.error(e);fail(res,500,'AI request failed');}
}
