import {admin,session,fail,cors} from './_shared.js';
export default async function handler(req,res){
 if(cors(req,res))return;
 if(req.method!=='GET')return fail(res,405,'Method not allowed');
 try{
  const user=await session(req);if(!user)return fail(res,401,'Sign in required');
  const limit=Math.min(Math.max(Number(req.query.limit)||100,1),500);
  const page=Math.max(Number(req.query.page)||0,0);
  let q=admin().from('permits').select('id,city,address,neighbourhood,lat,lng,description,category,signal,application_date,issued_date,stage,est_cost,postal_fsa,source_url,signal_reasons,change_of_use,work_type,current_use,proposed_use,structure_type,permit_num',{count:'exact'}).order('application_date',{ascending:false,nullsFirst:false}).order('id',{ascending:true}).range(page*limit,(page+1)*limit-1);
  if(req.query.city)q=q.eq('city',String(req.query.city).slice(0,80));
  const {data,error,count}=await q;if(error)throw error;
  res.status(200).json({data,count,page,limit});
 }catch(e){console.error(e);fail(res,500,'Could not load permits');}
}
