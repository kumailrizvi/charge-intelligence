import { createClient } from '@supabase/supabase-js';
export const env = name => { if (!process.env[name]) throw new Error(`Missing ${name}`); return process.env[name]; };
export const admin = () => createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
export async function session(req){
 const token=(req.headers.authorization||'').match(/^Bearer (.+)$/i)?.[1];
 if(!token) return null;
 const client=createClient(env('SUPABASE_URL'),env('SUPABASE_ANON_KEY'),{auth:{persistSession:false}});
 const {data,error}=await client.auth.getUser(token);
 return error?null:data.user;
}
export const fail=(res,code,message)=>res.status(code).json({error:message});
export const cors=(req,res)=>{res.setHeader('Cache-Control','no-store');
const origin = req.headers.origin;
if (origin && [
    'http://localhost:8000','http://127.0.0.1:8000',
  'http://localhost:3000',
  'http://127.0.0.1:3000'
].includes(origin)) {
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
}res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,PATCH,DELETE,OPTIONS');if(req.method==='OPTIONS'){res.status(204).end();return true;}return false;};
