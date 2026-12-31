onhashchange=render
let uid,seq=0,queue=Promise.resolve()
$('#add').style.display='none'
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js')
function login(msg=''){
 ready=0
 $('#m').innerHTML='<h1>Casa nostra</h1><form class="box"><input type="email" placeholder="Correu electrònic" autocomplete="username" required><input type="password" placeholder="Contrasenya" autocomplete="current-password" required><button class="p">Entra</button><small>'+msg+'</small></form><button type="button" id="forgot">He oblidat la contrasenya</button>'
 $('#forgot').onclick=()=>requestRecovery($('form').elements[0].value)
 $('form').onsubmit=async e=>{
  e.preventDefault()
  const [a,b]=e.target.elements
  const {error}=await db.auth.signInWithPassword({email:a.value.trim(),password:b.value})
  if(error)login('No s’ha pogut iniciar la sessió.')
  else location.reload()
 }
}
function requestRecovery(email){
 $('#m').innerHTML='<h1>Recupera l’accés</h1><form class="box"><p>T’enviarem un enllaç per triar una contrasenya nova.</p><input type="email" placeholder="Correu electrònic" autocomplete="email" required><button class="p">Envia’m l’enllaç</button><small role="status"></small></form><button id="backLogin">Torna a l’entrada</button>'
 const form=$('form'),[address,send]=form.elements
 address.value=email
 $('#backLogin').onclick=()=>login()
 form.onsubmit=async e=>{
  e.preventDefault()
  if(send.disabled)return
  send.disabled=true
  const msg=form.querySelector('small')
  msg.textContent='Enviant…'
  try{
   const {error}=await db.auth.resetPasswordForEmail(address.value.trim(),{redirectTo:new URL('./',location.href).href})
   if(error)throw error
   msg.textContent='Si el compte està autoritzat, rebràs un correu. Obre l’enllaç al navegador del mòbil. Revisa també el correu brossa.'
   send.textContent='Sol·licitud enviada'
  }catch(err){
   msg.textContent=err.status===429?'Massa intents. Torna-ho a provar més tard.':'No s’ha pogut demanar l’enllaç. Torna-ho a provar més tard.'
   send.disabled=false
  }
 }
}
async function load(){
 const token=++seq,next={tasks:{},items:{},config:{}}
 for(let from=0;;from+=500){
  const {data,error}=await db.from('casa').select().order('grup').order('id').range(from,from+499)
  if(token!==seq)return
  if(error)return toast('Sense connexió. Torna a obrir l’aplicació.')
  for(const r of data)next[r.grup][r.id]=r.val
  if(data.length<500)break
 }
 saved=next;ready=1;$('#add').style.display='';render()
}
function put(grup,id,val){
 queue=queue.then(async()=>{
 const {error}=await db.from('casa').upsert({grup,id,val:val||{del:true}})
 if(error)throw error
 await load()
 }).catch(()=>toast('No s’ha desat el canvi. Torna-ho a provar.'))
 return queue
}
async function start(){
 if(!PUBLIC.url||!window.supabase){$('#m').textContent='Casa nostra · Connexió pendent';return}
 const params=new URLSearchParams(location.hash.slice(1))
 const recovery=params.get('type')==='recovery'&&params.has('access_token')&&params.has('refresh_token')
 db=supabase.createClient(PUBLIC.url,PUBLIC.key,{auth:{storageKey:'casa-nostra'}})
 const {data:{session}}=await db.auth.getSession()
 if(params.has('error')||(recovery&&session?.access_token!==params.get('access_token')))return login('L’enllaç ha caducat o ja s’ha utilitzat.')
 if(!session)return login()
 if(recovery)sessionStorage.setItem('renova',session.user.id)
 if(sessionStorage.getItem('renova')===session.user.id)return renew(session.user)
 uid=session.user.id
 db.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')location.reload()})
 const {data}=await db.from('membres').select()
 me=data?.find(m=>m.uid===uid)?.rol
 if(!me){$('#m').innerHTML='Accés no disponible. <button id="surt">Surt</button>';$('#surt').onclick=()=>db.auth.signOut({scope:'local'});return}
 for(const m of data)NAME[m.rol]=esc(m.nom)
 db.channel('llar').on('postgres_changes',{event:'*',schema:'public',table:'casa'},load).subscribe(s=>{if(s==='SUBSCRIBED')load()})
 document.onvisibilitychange=()=>{if(!document.hidden)load()}
 window.ononline=load
 await load()
}
function controls(){
 if(!$('#exit'))return
 $('#export').onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(saved,null,2)],{type:'application/json'}))
 a.download='casa-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }
 $('#exit').onclick=async()=>{
 const s=await navigator.serviceWorker?.getRegistration()
 const p=await s?.pushManager?.getSubscription()
 if(p){await p.unsubscribe();await db.from('avisos').delete().eq('endpoint',p.endpoint)}
 await db.auth.signOut({scope:'local'})
 }
 $('#push').onclick=async()=>{
 try{
 if(!('PushManager' in window))return toast('Obre l’app des de la pantalla d’inici en un mòbil compatible.')
 if(await Notification.requestPermission()!=='granted')return toast('Cal permetre les notificacions.')
 const reg=await navigator.serviceWorker.ready
 const p=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:PUBLIC.vapid})
 const {error}=await db.from('avisos').upsert({uid,endpoint:p.endpoint,sub:p.toJSON()})
 if(error)throw error
 toast('Avisos activats en aquest mòbil.')
 }catch{toast('No s’han pogut activar els avisos.')}
 }
}
start().catch(()=>toast('Comprova la connexió i torna a obrir l’app.'))

function makePassword(){
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789-_!@#$%'
 let password
 do{
 password=Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>alphabet[x&63]).join('')
 }while(!/[A-Z]/.test(password)||!/[a-z]/.test(password)||!/[0-9]/.test(password)||!/[!@#$%_-]/.test(password))
 return password
}
function renew(user){
 $('#m').innerHTML='<h1>Casa nostra</h1><p>Contrasenya nova només per a Casa nostra</p><p id="account"></p><button id="generate">Genera una contrasenya</button><form class="box"><input type="password" placeholder="Contrasenya nova (mínim 10 caràcters)" minlength="10" autocomplete="new-password" required><input type="password" placeholder="Repeteix la contrasenya" autocomplete="new-password" required><button class="p">Desa la contrasenya</button><small role="alert"></small></form><button id="reveal">Mostra la contrasenya</button><p>Guarda-la al gestor de contrasenyes del mòbil abans de desar-la.</p>'
 $('#account').textContent=user.email
 const inputs=Array.from($('form').querySelectorAll('input'))
 const show=visible=>{
  inputs.forEach(i=>i.type=visible?'text':'password')
  $('#reveal').textContent=visible?'Amaga la contrasenya':'Mostra la contrasenya'
 }
 $('#generate').onclick=()=>{
  show(false)
  const password=makePassword()
  inputs.forEach(i=>i.value=password)
  $('form small').textContent='Contrasenya generada al mòbil. Encara no s’ha desat.'
 }
 $('#reveal').onclick=()=>show(inputs[0].type==='password')
 $('form').onsubmit=async e=>{
  e.preventDefault()
  const [a,b,btn]=e.target.elements
  const msg=e.target.querySelector('small')
  if(a.value!==b.value){msg.textContent='Les contrasenyes no coincideixen.';return}
  btn.disabled=true
  try{
   const current=await db.auth.getUser()
   if(current.data.user?.id!==user.id){msg.textContent="La sessió ha canviat. Demana un altre enllaç.";return}
   const {error}=await db.auth.updateUser({password:a.value})
   if(error){msg.textContent='No s’ha pogut desar. Prova una altra contrasenya o demana un enllaç nou.';return}
   sessionStorage.removeItem('renova')
   $('#m').textContent='Contrasenya desada. Ja pots entrar des de la icona de Casa nostra.'
   await db.auth.signOut({scope:'global'})
   login('Contrasenya desada. Ja pots entrar des de la icona de Casa nostra.')
  }catch{msg.textContent='Comprova la connexió i torna-ho a provar.'}
  finally{btn.disabled=false}
 }
}
