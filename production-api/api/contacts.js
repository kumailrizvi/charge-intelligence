import {session,fail,cors,env} from './_shared.js';
export default async function handler(req,res){
 if(cors(req,res))return;
 if(req.method!=='GET')return fail(res,405,'Method not allowed');
 try{
  if(!await session(req))return fail(res,401,'Sign in required');
  const query=String(req.query.q||'').trim();if(query.length<5||query.length>160)return fail(res,400,'Provide business name and city/address');
  const url=new URL('https://places.googleapis.com/v1/places:searchText');
  const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json','X-Goog-Api-Key':env('GOOGLE_PLACES_API_KEY'),'X-Goog-FieldMask':'places.id,places.displayName,places.formattedAddress,places.websiteUri,places.nationalPhoneNumber,places.googleMapsUri'},body:JSON.stringify({textQuery:query,pageSize:5})});
  if(!r.ok)return fail(res,502,'Contact lookup unavailable');
  const json=await r.json();res.status(200).json({candidates:(json.places||[]).map(x=>({name:x.displayName?.text,address:x.formattedAddress,phone:x.nationalPhoneNumber,website:x.websiteUri,source:x.googleMapsUri,provider_id:x.id})),verified_match:false,note:'Candidates only; confirm identity before using contact information.'});
 }catch(e){console.error(e);fail(res,500,'Contact lookup failed');}
}
