'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const STORES=['convs','mems','tasks','notes'],DEF={name:'David',mem:true,reduce:false,api:'',tone:'equilibrada'};
const S={cfg:{...DEF},convs:[],mems:[],tasks:[],notes:[],cur:localStorage.getItem('jarvis.cur')};
try{Object.assign(S.cfg,JSON.parse(localStorage.getItem('jarvis.cfg')||'{}'))}catch{}
const saveCfg=()=>localStorage.setItem('jarvis.cfg',JSON.stringify(S.cfg));

/* IndexedDB — cada registro tem id e updatedAt, pronto para sincronizar */
let IDB;
const idb={open:()=>new Promise((ok,no)=>{const r=indexedDB.open('jarvis',1);r.onupgradeneeded=()=>STORES.forEach(s=>r.result.createObjectStore(s,{keyPath:'id'}));r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}),
 tx:(s,m,f)=>new Promise((ok,no)=>{const t=IDB.transaction(s,m),q=f(t.objectStore(s));t.oncomplete=()=>ok(q&&q.result);t.onerror=()=>no(t.error)}),
 all:s=>idb.tx(s,'readonly',o=>o.getAll()),put:(s,v)=>idb.tx(s,'readwrite',o=>o.put(v)),
 del:(s,id)=>idb.tx(s,'readwrite',o=>o.delete(id)),clear:s=>idb.tx(s,'readwrite',o=>o.clear())};
const put=(s,o)=>{o.updatedAt=Date.now();return idb.put(s,o).catch(()=>{$('#h-store').textContent='Erro'})};
const del=(s,o)=>{S[s]=S[s].filter(x=>x!==o);return idb.del(s,o.id).catch(()=>{})};

/* navegação */
function go(p){$$('.page').forEach(x=>x.classList.toggle('active',x.id==='p-'+p));
 $$('.nav').forEach(n=>{const on=n.dataset.go===p;n.classList.toggle('on',on);on?n.setAttribute('aria-current','page'):n.removeAttribute('aria-current')});
 $('#main').scrollTop=0;if(p==='chat')drawChat();if(p==='home')home();if(p==='settings')cfgInfo()}
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)go(b.dataset.go)});

/* teclado virtual do iPhone */
const vv=window.visualViewport;
const fit=()=>{document.documentElement.style.setProperty('--app-h',(vv?vv.height:innerHeight)+'px');scrollTo(0,0)};
vv&&vv.addEventListener('resize',fit);fit();
document.addEventListener('focusin',e=>{if(e.target.matches('input,textarea'))document.body.classList.add('kb')});
document.addEventListener('focusout',()=>document.body.classList.remove('kb'));

/* orb: idle, processing, speaking (respondendo), offline */
const LABEL={idle:'Em repouso',processing:'Processando',speaking:'Respondendo',offline:'Sem conexão'};
let busy='idle';
function orb(s){if(s)busy=s;const v=navigator.onLine?busy:'offline';$('#orb').dataset.state=v;$('#orb-label').textContent=LABEL[v]}
function net(){const on=navigator.onLine;$('#net').classList.toggle('off',!on);$('#net-t').textContent=on?'Online':'Offline';
 $('#h-net').textContent=on?'Conectada':'Sem internet';orb()}
addEventListener('online',net);addEventListener('offline',net);

function home(){const h=new Date().getHours(),n=S.cfg.name||'';
 $('#greet').textContent=(h<5?'Boa madrugada':h<12?'Bom dia':h<18?'Boa tarde':'Boa noite')+(n?`, ${n}.`:'.');
 $('#today').textContent=new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
 $('#s-conv').textContent=S.convs.length;$('#s-mem').textContent=S.mems.length;$('#s-task').textContent=S.tasks.filter(t=>!t.done).length;
 $('#h-ai').textContent=S.cfg.api?'Backend configurado':'Não conectada';net()}

/* camada de IA: o app só fala com o seu backend. Trocar de provedor = trocar o backend. */
const ai={async stream(msgs,onChunk){
 if(!navigator.onLine)throw new Error('Sem internet. O JARVIS precisa de conexão para responder.');
 if(!S.cfg.api)throw new Error('A IA ainda não está conectada. Informe o endereço do backend em Ajustes.');
 const memory=S.cfg.mem?S.mems.filter(m=>m.on).map(m=>`[${m.cat}] ${m.text}`):[];
 const r=await fetch(S.cfg.api,{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({messages:msgs.map(m=>({role:m.r==='u'?'user':'assistant',content:m.t})),memory,user:S.cfg.name,personality:S.cfg.tone})});
 if(!r.ok)throw new Error('O servidor respondeu com erro '+r.status+'.');
 if((r.headers.get('content-type')||'').includes('json')){const j=await r.json();if(!j.reply)throw new Error('Resposta inválida do servidor.');onChunk(j.reply);return}
 const rd=r.body.getReader(),dec=new TextDecoder();let got=false;
 for(;;){const{done,value}=await rd.read();if(done)break;const x=dec.decode(value,{stream:true});if(x){got=true;onChunk(x)}}
 if(!got)throw new Error('O servidor não enviou resposta.')}};

/* chat */
const cur=()=>S.convs.find(c=>c.id===S.cur);
function newConv(){const c={id:uid(),title:'Nova conversa',msgs:[],at:Date.now()};S.convs.unshift(c);S.cur=c.id;localStorage.setItem('jarvis.cur',c.id);put('convs',c);return c}
function fmt(box,t){t.split(/```/).forEach((part,i)=>{if(i%2)box.append(el('pre',null,part.replace(/^\w*\n/,'')));
 else part.split(/`([^`]+)`/).forEach((x,j)=>box.append(j%2?el('code',null,x):document.createTextNode(x)))})}
function bubble(m){const d=el('div','msg '+m.r);fmt(d,m.t);
 if(m.r==='a'&&m.t){const b=el('button','cp','Copiar');b.onclick=()=>{navigator.clipboard?.writeText(m.t);b.textContent='Copiado'};d.append(b)}return d}
function drawChat(){const c=cur()||(S.convs[0]&&(S.cur=S.convs[0].id,S.convs[0]));const box=$('#msgs');box.replaceChildren();
 $('#conv-title').textContent=c?c.title:'Nova conversa';
 if(!c||!c.msgs.length)box.append(el('div','msg s','Escreva abaixo para começar.'));else c.msgs.forEach(m=>box.append(bubble(m)));
 box.scrollTop=box.scrollHeight;drawConvs()}
function drawConvs(){const q=$('#conv-search').value.toLowerCase(),l=$('#conv-list');l.replaceChildren();
 const f=S.convs.filter(c=>!q||c.title.toLowerCase().includes(q)||c.msgs.some(m=>m.t.toLowerCase().includes(q)));
 if(!f.length)l.append(el('p','muted tiny','Nenhuma conversa encontrada.'));
 f.forEach(c=>{const b=el('button','conv'+(c.id===S.cur?' on':''),c.title);b.onclick=()=>{S.cur=c.id;localStorage.setItem('jarvis.cur',c.id);$('#conv-panel').hidden=true;drawChat()};l.append(b)})}
let sending=false;
async function send(text){text=text.trim();if(!text||sending)return;sending=true;
 const c=cur()||newConv();c.msgs.push({r:'u',t:text});if(c.title==='Nova conversa')c.title=text.slice(0,40);c.at=Date.now();
 const m={r:'a',t:''};c.msgs.push(m);drawChat();orb('processing');
 const node=$('#msgs').lastElementChild;node.classList.add('live');
 try{await ai.stream(c.msgs.filter(x=>x!==m&&x.r!=='s'),x=>{orb('speaking');m.t+=x;node.replaceChildren();fmt(node,m.t);$('#msgs').scrollTop=1e9})}
 catch(e){if(!m.t)c.msgs.splice(c.msgs.indexOf(m),1);c.msgs.push({r:'s',t:e.message})}
 sending=false;orb('idle');put('convs',c);drawChat()}
$('#chat-form').onsubmit=e=>{e.preventDefault();const i=$('#chat-in'),t=i.value;i.value='';send(t)};
$('#conv-toggle').onclick=()=>{const p=$('#conv-panel');p.hidden=!p.hidden};
$('#conv-new').onclick=()=>{newConv();drawChat()};
$('#conv-search').oninput=drawConvs;
$('#conv-rename').onclick=()=>{const c=cur();if(!c)return;const n=prompt('Novo nome da conversa:',c.title);if(n&&n.trim()){c.title=n.trim();put('convs',c);drawChat()}};
$('#conv-del').onclick=()=>{const c=cur();if(!c||!confirm('Excluir esta conversa?'))return;del('convs',c);S.cur=null;drawChat()};

/* memória */
const CATS=['Pessoal','Preferências','Projetos','Objetivos','Importante'];
CATS.forEach(c=>$('#mem-f').append(new Option(c,c)));
function drawMem(){const q=$('#mem-q').value.toLowerCase(),f=$('#mem-f').value,l=$('#mem-list');l.replaceChildren();
 const r=S.mems.filter(m=>(!f||m.cat===f)&&(!q||m.text.toLowerCase().includes(q)));
 if(!r.length)l.append(el('p','muted','Nada guardado ainda. Escreva acima algo que o JARVIS deve lembrar.'));
 r.forEach(m=>{const d=el('div','item'+(m.on?'':' off'));d.append(el('p',null,m.text));const mt=el('div','meta');mt.append(el('span',null,m.cat));
  const a=(t,fn)=>{const b=el('button',null,t);b.onclick=fn;mt.append(b)};
  a(m.on?'Desativar':'Ativar',()=>{m.on=!m.on;put('mems',m);drawMem()});
  a('Editar',()=>{const n=prompt('Editar lembrança:',m.text);if(n&&n.trim()){m.text=n.trim();put('mems',m);drawMem()}});
  a('Excluir',()=>{del('mems',m);drawMem()});d.append(mt);l.append(d)})}
$('#mem-form').onsubmit=e=>{e.preventDefault();const t=$('#mem-in').value.trim();if(!t)return;
 const m={id:uid(),text:t,cat:$('#mem-cat').value,on:true};S.mems.unshift(m);put('mems',m);$('#mem-in').value='';drawMem()};
$('#mem-q').oninput=drawMem;$('#mem-f').onchange=drawMem;

/* ferramentas (MVP: tarefas e notas) */
$$('.tab').forEach(t=>t.onclick=()=>{$$('.tab').forEach(x=>x.classList.toggle('on',x===t));$$('.tabpane').forEach(p=>p.classList.toggle('on',p.id==='t-'+t.dataset.tab))});
function listOf(box,arr,empty,render){box.replaceChildren();if(!arr.length)box.append(el('p','muted',empty));arr.forEach(x=>box.append(render(x)))}
function drawTasks(){listOf($('#task-list'),S.tasks,'Nenhuma tarefa. Adicione a primeira.',t=>{const d=el('div','item'+(t.done?' off':'')),m=el('div','meta');d.append(el('p',null,t.text));
 const a=(x,fn)=>{const b=el('button',null,x);b.onclick=fn;m.append(b)};
 a(t.done?'Reabrir':'Concluir',()=>{t.done=!t.done;put('tasks',t);drawTasks()});a('Excluir',()=>{del('tasks',t);drawTasks()});d.append(m);return d})}
function drawNotes(){listOf($('#note-list'),S.notes,'Nenhuma nota ainda.',n=>{const d=el('div','item'),m=el('div','meta');d.append(el('p',null,n.text));
 m.append(el('span',null,new Date(n.at).toLocaleDateString('pt-BR')));const b=el('button',null,'Excluir');b.onclick=()=>{del('notes',n);drawNotes()};m.append(b);d.append(m);return d})}
$('#task-form').onsubmit=e=>{e.preventDefault();const v=$('#task-in').value.trim();if(!v)return;const t={id:uid(),text:v,done:false};S.tasks.unshift(t);put('tasks',t);$('#task-in').value='';drawTasks()};
$('#note-form').onsubmit=e=>{e.preventDefault();const v=$('#note-in').value.trim();if(!v)return;const n={id:uid(),text:v,at:Date.now()};S.notes.unshift(n);put('notes',n);$('#note-in').value='';drawNotes()};

/* ajustes */
function cfgInfo(){$('#s-memn').textContent=S.mems.length;$('#s-hisn').textContent=S.convs.length+' conversas';
 $('#s-conn').textContent=!navigator.onLine?'Offline':S.cfg.api?'Online, backend configurado':'Online, sem backend'}
function cfgInit(){$('#s-name').value=S.cfg.name;$('#s-api').value=S.cfg.api;$('#s-tone').value=S.cfg.tone;$('#s-mem-on').checked=S.cfg.mem;$('#s-motion').checked=S.cfg.reduce;document.body.classList.toggle('reduce',S.cfg.reduce)}
$('#s-name').oninput=e=>{S.cfg.name=e.target.value;saveCfg();home()};
$('#s-api').onchange=e=>{S.cfg.api=e.target.value.trim();saveCfg();home();cfgInfo()};
$('#s-tone').onchange=e=>{S.cfg.tone=e.target.value;saveCfg()};
$('#s-mem-on').onchange=e=>{S.cfg.mem=e.target.checked;saveCfg()};
$('#s-motion').onchange=e=>{S.cfg.reduce=e.target.checked;saveCfg();document.body.classList.toggle('reduce',S.cfg.reduce)};
async function wipe(s,msg){if(!confirm(msg))return;S[s]=[];if(s==='convs')S.cur=null;await idb.clear(s).catch(()=>{});cfgInfo();home();drawMem();drawChat()}
$('#s-memclr').onclick=()=>wipe('mems','Apagar todas as lembranças?');
$('#s-hisclr').onclick=()=>wipe('convs','Apagar todo o histórico de conversas?');
$('#s-export').onclick=()=>{const b=new Blob([JSON.stringify({cfg:{...S.cfg,api:''},convs:S.convs,mems:S.mems,tasks:S.tasks,notes:S.notes},null,2)],{type:'application/json'});
 const a=el('a');a.href=URL.createObjectURL(b);a.download='jarvis-dados.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)};
$('#s-clear').onclick=async()=>{if(!confirm('Apagar conversas, lembranças, tarefas, notas e ajustes deste aparelho?'))return;
 for(const s of STORES)await idb.clear(s).catch(()=>{});Object.keys(localStorage).filter(k=>k.startsWith('jarvis.')).forEach(k=>localStorage.removeItem(k));location.reload()};

/* início: abre o banco, migra dados da v1.1 (localStorage) e desenha */
(async function init(){
 cfgInit();home();
 try{IDB=await idb.open();
  for(const s of STORES){let a=await idb.all(s);
   if(!a.length){try{const old=JSON.parse(localStorage.getItem('jarvis.'+s)||'null');if(Array.isArray(old)){for(const o of old)await idb.put(s,o);a=old}}catch{}}
   localStorage.removeItem('jarvis.'+s);S[s]=a}
  S.convs.sort((x,y)=>(y.at||0)-(x.at||0));
 }catch{$('#h-store').textContent='Indisponível'}
 drawMem();drawTasks();drawNotes();home();
 if('serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
})();