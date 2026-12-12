// Backend do JARVIS (Cloudflare Worker). A chave da IA fica aqui, nunca no app.
// Para trocar de provedor, altere só a chamada a "upstream" e o parser do stream.
const TONES={equilibrada:'Seja claro e natural, nem seco nem prolixo.',direta:'Seja o mais direto e curto possível.',
 detalhada:'Explique com profundidade e exemplos quando ajudar.',formal:'Use tom formal e profissional.'};
export default{async fetch(req,env){
 const cors={'Access-Control-Allow-Origin':env.ALLOWED_ORIGIN||'*','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST,OPTIONS'};
 const fail=(m,s)=>new Response(m,{status:s,headers:cors});
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return fail('Método não permitido',405);
 let b;try{b=await req.json()}catch{return fail('JSON inválido',400)}
 const msgs=(Array.isArray(b.messages)?b.messages:[]).slice(-30).filter(m=>m&&['user','assistant'].includes(m.role)&&typeof m.content==='string'&&m.content&&m.content.length<=8000);
 if(!msgs.length||msgs[msgs.length-1].role!=='user')return fail('Mensagens inválidas',400);
 const mem=(Array.isArray(b.memory)?b.memory:[]).slice(0,50).map(x=>String(x).slice(0,300));
 const system=`Você é o JARVIS, assistente pessoal do usuário${b.user?' '+String(b.user).slice(0,24):''}. Fale português do Brasil. Seja inteligente, educado, objetivo e proativo quando fizer sentido. Mantenha o contexto da conversa. Se não souber algo, admita; nunca invente informações. ${TONES[b.personality]||TONES.equilibrada}`
  +(mem.length?`\n\nLembranças que o usuário autorizou você a usar:\n- ${mem.join('\n- ')}`:'');
 const up=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'x-api-key':env.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01','content-type':'application/json'},
  body:JSON.stringify({model:env.MODEL||'claude-sonnet-5-5',max_tokens:1500,stream:true,system,messages:msgs})});
 if(!up.ok)return fail('Erro do provedor de IA ('+up.status+')',502);
 let buf='';const dec=new TextDecoder(),enc=new TextEncoder();
 const out=up.body.pipeThrough(new TransformStream({transform(chunk,ctl){buf+=dec.decode(chunk,{stream:true});const lines=buf.split('\n');buf=lines.pop();
  for(const l of lines){if(!l.startsWith('data:'))continue;try{const j=JSON.parse(l.slice(5));if(j.type==='content_block_delta'&&j.delta?.text)ctl.enqueue(enc.encode(j.delta.text))}catch{}}}}));
 return new Response(out,{headers:{...cors,'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}})}};