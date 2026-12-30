const VERSION_OPTIONS = ['auto','1.8.9','1.12.2','1.16.5','1.18.2','1.20.1','1.20.4','1.21.1','1.21.4','1.21.6','1.21.11','26.1','26.2','26.3','26.4','26.4.1'];
const state = { profiles: [], bots: new Map(), logs: new Map(), inventory: [], dialogs: new Map(), currentId: null, page: 'chat', settings: {backgroundOverlay:0.72,connectGapMs:1400,accentColor:'#ff6a00',queueWaitMinutes:120}, secureStorageAvailable:false, authUrl:null };
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const el = (tag, cls, text) => { const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n; };
function toast(message, kind='') { const n=el('div','toast '+kind,message); $('#toast-stack').append(n); setTimeout(()=>n.remove(),4200); }
async function invoke(action, success) { try { const result=await action(); if(success)toast(success,'success'); return result; } catch(e) { toast(e.message||String(e),'error'); return null; } }
function profile(id=state.currentId) { return state.profiles.find(p=>p.id===id)||null; }
function bot(id=state.currentId) { return state.bots.get(id)||null; }
function initials(name) { return String(name||'DK').slice(0,2).toUpperCase(); }
function statusText(s) { return ({online:'Çevrimiçi',connecting:'Bağlanıyor','logging-in':'Giriş yapılıyor',reconnecting:'Yeniden bağlanıyor',error:'Hata',offline:'Çevrimdışı'})[s]||'Çevrimdışı'; }
function statusClass(s) { return ({online:'online',connecting:'connecting','logging-in':'logging-in',reconnecting:'reconnecting',error:'error'})[s]||'offline'; }
function applyAccentColor(value) { const color=/^#[0-9a-f]{6}$/i.test(String(value||''))?String(value):'#ff6a00'; const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)).join(', '); document.documentElement.style.setProperty('--orange',color); document.documentElement.style.setProperty('--orange-2',color); document.documentElement.style.setProperty('--orange-soft','rgba('+rgb+', .14)'); document.documentElement.style.setProperty('--accent-rgb',rgb); }
function setBackground(data) { $('.app-backdrop').style.backgroundImage=data?'url("'+data+'")':''; $('#settings-preview').style.backgroundImage=data?'url("'+data+'")':'linear-gradient(135deg,#3a271b,#141416)'; $('#app').style.setProperty('--bg-overlay',String(state.settings.backgroundOverlay??.72)); applyAccentColor(state.settings.accentColor); }

function renderAccounts() {
  const list=$('#account-list'); list.replaceChildren(); $('#account-count').textContent='('+state.profiles.length+')';
  if(!state.profiles.length) { const empty=el('div','empty-state'); empty.style.minHeight='160px'; empty.append(el('div','empty-glyph','◌'),el('strong','','Henüz hesap yok'),el('span','','Yeni Hesap Ekle ile ilk botunu oluştur.')); list.append(empty); return; }
  state.profiles.forEach(p=>{
    const b=bot(p.id), card=el('div','account-card '+(p.id===state.currentId?'active':'')); card.dataset.id=p.id;
    const avatar=el('div','avatar',initials(p.username)), copy=el('div','account-copy');
    copy.append(el('div','account-name',p.username));
    const st=el('div','account-status'); st.append(el('i','dot '+statusClass(b&&b.status)),el('span','',statusText(b&&b.status))); copy.append(st);
    const actions=el('div','account-actions');
    const edit=el('button','mini-action','⚙'); edit.type='button'; edit.title='Hesap ayarları'; edit.dataset.action='edit'; edit.dataset.id=p.id;
    const toggle=el('button','mini-action '+(b&&b.status==='online'?'stop':'play'),b&&b.status==='online'?'■':'▶'); toggle.type='button'; toggle.title='Bağlan / Durdur'; toggle.dataset.action='toggle'; toggle.dataset.id=p.id;
    actions.append(edit,toggle); card.append(avatar,copy,actions);
    card.addEventListener('click',e=>{ if(!e.target.closest('button'))selectAccount(p.id); }); list.append(card);
  });
}
function renderQueueInfo() { const node=$('#queue-info'); const b=bot(); if(!node)return; if(!b||!b.queueWaitStartedAt||b.status!=='logging-in'){node.textContent='';return;} const elapsed=Math.max(0,Date.now()-Number(b.queueWaitStartedAt)); const place=Number.isInteger(b.queuePosition)&&b.queuePosition>0?'Sıra #'+b.queuePosition:'Sıra bilgisi bekleniyor'; node.textContent=place+' • Bekleme '+uptime(elapsed); }
function renderSelected() {
  const p=profile(), b=bot();
  $('#selected-name').textContent=p?p.username:'Hesap seçilmedi'; $('#selected-avatar').textContent=p?initials(p.username):'DK';
  $('#selected-meta').textContent=p?(p.host+':'+p.port+' • '+(p.authType==='microsoft'?'Microsoft':'Offline')+' • '+(p.version==='auto'?'Otomatik sürüm':p.version)):'Yeni bir hesap ekleyerek başlayabilirsin.';
  const pill=$('#selected-state'); pill.className='status-pill status-'+statusClass(b&&b.status); pill.replaceChildren(el('i'),document.createTextNode(statusText(b&&b.status)));
  $('#selected-connect-btn').disabled=!p; $('#selected-delete-btn').disabled=!p; $('#selected-connect-btn').textContent=b&&b.status==='online'?'■ Bağlantıyı Kes':'▶ Bağlan';
  $('#selected-connect-btn').classList.toggle('btn-danger-outline',!!(b&&b.status==='online')); $('#selected-connect-btn').classList.toggle('btn-primary',!(b&&b.status==='online'));
  $('#auto-home-toggle').disabled=!p; $('#auto-home-toggle').checked=!!(p&&p.autoHome); $('#inventory-account').textContent=p?p.username.toUpperCase():'HESAP SEÇİLMEDİ';
  $('#footer-status').replaceChildren(el('i','footer-dot'),document.createTextNode(p?(statusText(b&&b.status).toUpperCase()+' • '+p.host+':'+p.port):'BEKLENİYOR • Henüz bağlantı yok'));
  $('.main-footer').classList.toggle('connected',!!(b&&b.status==='online')); renderStats(); renderQueueInfo(); renderWorldMap(); if(state.page==='screen')renderCurrentScreen();
}
function selectAccount(id) {
  state.currentId=id;
  renderAccounts();renderSelected();renderChat();renderInventory();
  const pending=id?state.dialogs.get(id):null;
  if(pending){if(state.page!=='screen')selectPage('screen');else renderServerDialog(id,pending);}
  else if(state.page==='screen')renderScreenEmpty();
}
function appendChat(id,item) { if(!state.logs.has(id))state.logs.set(id,[]); const lines=state.logs.get(id); lines.push(item); if(lines.length>1200)lines.splice(0,lines.length-1200); if(id===state.currentId&&state.page==='chat') { const f=$('#chat-filter').value.trim().toLowerCase(); if(!f||String(item.message).toLowerCase().includes(f))appendChatNode(item); updateChatEmpty(); } }
function appendChatNode(item) { const log=$('#chat-log'); const empty=log.querySelector('.empty-state'); if(empty)empty.remove(); const row=el('div','chat-line '+(item.level||'')); row.append(el('span','time',new Date(item.at||Date.now()).toLocaleTimeString('tr-TR')),document.createTextNode(item.message||'')); log.append(row); while(log.children.length>1200)log.firstElementChild.remove(); log.scrollTop=log.scrollHeight; }
function renderChat() { const log=$('#chat-log'); log.replaceChildren(); const lines=state.logs.get(state.currentId)||[], f=$('#chat-filter').value.trim().toLowerCase(); lines.filter(x=>!f||String(x.message).toLowerCase().includes(f)).forEach(appendChatNode); updateChatEmpty(); }
function updateChatEmpty() { const log=$('#chat-log'); if(log.children.length)return; const empty=el('div','empty-state'); empty.append(el('div','empty-glyph','◌'),el('strong','','Henüz bağlantı yok'),el('span','','Bir hesap seçip sunucuya bağlan.')); log.append(empty); }
function renderInventory() { const grid=$('#inventory-grid'); grid.replaceChildren(); for(let i=0;i<45;i++){const item=state.inventory[i],filled=!!(item&&item.name&&item.count>0),slot=el('div','inventory-slot '+(filled?'filled':'')); slot.append(el('span','slot-number','SLOT '+(i+1)),el('span','item-name',filled?item.displayName:'Boş'),el('span','item-count',filled?'×'+item.count:'')); if(filled)slot.title=item.displayName+' | '+item.name+' | '+item.count; grid.append(slot);} }
function uptime(ms) { if(!ms)return '—'; const s=Math.floor(ms/1000); return [Math.floor(s/3600),Math.floor((s%3600)/60),s%60].map(x=>String(x).padStart(2,'0')).join(':'); }
function renderStats() { const b=bot(); $('#stat-status').textContent=statusText(b&&b.status).toUpperCase(); $('#stat-ping').textContent=b&&b.ping!=null?b.ping+' ms':'—'; $('#stat-health').textContent=b&&b.health!=null?b.health+' ♥ / '+(b.food??'—'):'—'; $('#stat-uptime').textContent=uptime(b&&b.uptimeMs); $('#stat-position').textContent=b&&b.position?[b.position.x,b.position.y,b.position.z].join(' / '):'—'; $('#stat-reconnect').textContent=String(b&&b.reconnectCount||0); }
function moveTabIndicator() {
  const nav=$('.tabbar'), active=nav?.querySelector('.tab.active'), marker=$('#tab-indicator');
  if(!nav||!active||!marker)return;
  marker.style.width=Math.max(0,active.offsetWidth-18)+'px';
  marker.style.transform='translateX('+(active.offsetLeft+9)+'px)';
}
function blockMapColor(name) {
  if(!name)return '#17191e';
  const n=String(name).toLowerCase();
  if(n==='air'||n.endsWith(':air'))return '#292c31';
  if(/water|kelp|seagrass|bubble/.test(n))return '#285b78';
  if(/lava|fire|magma/.test(n))return '#a95027';
  if(/grass|leaves|moss|fern|flower|vine|azalea|sapling|crop|wheat|cactus|bamboo/.test(n))return '#426c45';
  if(/sand|sandstone|terracotta|clay/.test(n))return '#a68d5e';
  if(/snow|ice|powder_snow/.test(n))return '#a7c8d5';
  if(/log|wood|planks|stem|hyphae|fence|door|trapdoor/.test(n))return '#77553b';
  if(/dirt|mud|mycelium|podzol|soul_soil/.test(n))return '#795b43';
  if(/stone|cobble|deepslate|ore|andesite|diorite|granite|tuff|bedrock|brick|concrete|gravel/.test(n))return '#666d76';
  return '#555c65';
}
function renderWorldMap() {
  if(state.page!=='automation')return;
  const canvas=$('#world-map'); if(!canvas)return;
  const context=canvas.getContext('2d'); if(!context)return;
  const b=bot(), map=b?.miniMap, width=canvas.width, height=canvas.height;
  context.clearRect(0,0,width,height);context.fillStyle='#15171b';context.fillRect(0,0,width,height);
  if(map&&Number.isInteger(map.size)&&Array.isArray(map.tiles)&&map.tiles.length===map.size*map.size) {
    const size=map.size,cell=width/size;
    for(let z=0;z<size;z++)for(let x=0;x<size;x++){context.fillStyle=blockMapColor(map.tiles[z*size+x]);context.fillRect(x*cell+1,z*cell+1,cell-2,cell-2);}
    context.strokeStyle='rgba(255,255,255,.075)';context.lineWidth=1;
    for(let i=0;i<=size;i++){const p=i*cell;context.beginPath();context.moveTo(p,0);context.lineTo(p,height);context.stroke();context.beginPath();context.moveTo(0,p);context.lineTo(width,p);context.stroke();}
    const cx=width/2,cy=height/2,yaw=Number(map.yaw)||0,dx=-Math.sin(yaw),dy=Math.cos(yaw),px=-dy,py=dx;
    context.beginPath();context.moveTo(cx+dx*26,cy+dy*26);context.lineTo(cx-dx*13+px*11,cy-dy*13+py*11);context.lineTo(cx-dx*13-px*11,cy-dy*13-py*11);context.closePath();
    context.fillStyle='#fff';context.shadowColor='rgba(0,0,0,.8)';context.shadowBlur=7;context.fill();context.shadowBlur=0;
    context.beginPath();context.arc(cx,cy,5,0,Math.PI*2);context.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--orange').trim()||'#ff6a00';context.fill();
    const p=map.position||b?.position;$('#map-coords').textContent=p?('X '+Math.round(p.x)+'  ·  Y '+Math.round(p.y)+'  ·  Z '+Math.round(p.z)):'Konum bekleniyor';
  } else {
    context.strokeStyle='rgba(255,255,255,.08)';context.lineWidth=1;
    for(let i=1;i<8;i++){const p=i*width/8;context.beginPath();context.moveTo(p,0);context.lineTo(p,height);context.stroke();context.beginPath();context.moveTo(0,p);context.lineTo(width,p);context.stroke();}
    $('#map-coords').textContent=b?.status==='online'?'Harita verisi yükleniyor':'Dünya bağlantısı bekleniyor';
  }
}
function renderScreenEmpty() {
  const p=profile(), b=bot();
  $('#server-screen-empty').classList.remove('screen-hidden');
  $('#server-screen-view').classList.add('screen-hidden');
  $('#server-screen-account').textContent=p?p.username.toUpperCase():'HESAP SEÇİLMEDİ';
  $('#server-screen-status').textContent=!p?'HESAP SEÇİLMEDİ':b&&b.status==='online'?'EKRAN BEKLENİYOR':'BOT BAĞLI DEĞİL';
  $('#server-dialog-inputs').replaceChildren();
  $('#server-dialog-actions').replaceChildren();
  $('#server-dialog-title').textContent='Sunucu doğrulaması';
  $('#server-dialog-description').textContent='';
  $('#server-dialog-hint').textContent=b&&b.status==='online'
    ?'Sunucudan yeni bir giriş veya kayıt formu bekleniyor.'
    :'Önce botu sunucuya bağla. Sunucunun gönderdiği desteklenen form burada açılır.';
}
function renderCurrentScreen() {
  const pending=state.currentId?state.dialogs.get(state.currentId):null;
  if(pending)renderServerDialog(state.currentId,pending);else renderScreenEmpty();
}
function renderServerDialog(id, dialog) {
  if(id!==state.currentId)return;
  $('#server-screen-empty').classList.add('screen-hidden');
  $('#server-screen-view').classList.remove('screen-hidden');
  $('#server-screen-account').textContent=profile(id)?.username?.toUpperCase()||'SEÇİLİ HESAP';
  $('#server-screen-status').textContent='FORM AKTİF';
  $('#server-dialog-title').textContent=dialog.title||'Sunucu doğrulaması';
  const description=$('#server-dialog-description');
  description.textContent=dialog.body||'Sunucunun gönderdiği doğrulama formunu doldur.';
  description.classList.toggle('screen-hidden',!description.textContent.trim());
  const fields=$('#server-dialog-inputs');
  fields.replaceChildren();
  for(const field of dialog.inputs||[]) {
    const wrapper=el('label','minecraft-dialog-field');
    wrapper.append(el('span','',field.label||field.key));
    let input;
    if(field.type==='boolean') {
      input=document.createElement('input');input.type='checkbox';input.checked=Boolean(field.initial);
    } else if(field.type==='single_option'&&field.options?.length) {
      input=document.createElement('select');
      for(const option of field.options){const opt=el('option','',option.label||option.value);opt.value=option.value;input.append(opt);}
      if(field.initial!==undefined)input.value=String(field.initial);
    } else if(field.type==='number_range') {
      input=document.createElement('input');input.type='number';input.min=String(field.min);input.max=String(field.max);input.step=String(field.step);input.value=String(field.initial??field.min);
    } else if(field.type==='text'&&field.multiline) {
      input=document.createElement('textarea');input.rows=Math.min(5,field.maxLines||3);input.maxLength=field.maxLength||2048;input.value=String(field.initial??'');
    } else if(field.type==='text') {
      input=document.createElement('input');
      const fieldName=field.key+' '+field.label;
      const isPassword=/pass|şifre|parola|password/i.test(fieldName);
      const isEmail=!isPassword&&/e-?posta|email|mail/i.test(fieldName);
      input.type=isPassword?'password':isEmail?'email':'text';
      input.maxLength=field.maxLength||128;
      input.autocomplete=isPassword?'new-password':isEmail?'email':'off';
      input.placeholder=isPassword?'Şifreni gir':isEmail?'E-posta adresini gir':'';
      input.value=String(field.initial??'');
    } else {
      wrapper.append(el('small','minecraft-dialog-unsupported','Bu alan türü henüz desteklenmiyor: '+field.type));
      fields.append(wrapper);
      continue;
    }
    input.dataset.dialogKey=field.key;
    input.dataset.dialogType=field.type;
    wrapper.append(input);
    fields.append(wrapper);
  }
  const actions=$('#server-dialog-actions');
  actions.replaceChildren();
  (dialog.actions||[]).forEach((action,index)=>{
    const positive=index===dialog.actions.length-1||/kayıt|register|giriş|login|devam|onay|submit|confirm|evet|yes/i.test(action.label||'');
    const button=el('button','minecraft-dialog-button '+(positive?'minecraft-dialog-button-primary':''),action.label||'Devam');
    button.type='button';
    button.disabled=!action.supported;
    if(!action.supported)button.title='Bu sunucu düğme türü henüz desteklenmiyor.';
    button.onclick=async()=>{
      if(button.disabled)return;
      button.disabled=true;
      const values={};
      fields.querySelectorAll('[data-dialog-key]').forEach(input=>{
        const key=input.dataset.dialogKey,type=input.dataset.dialogType;
        values[key]=type==='boolean'?input.checked:type==='number_range'?Number(input.value):input.value;
      });
      const result=await invoke(()=>window.dukor.submitDialog(id,index,values),'Form yanıtı sunucuya gönderildi.');
      if(!result)button.disabled=false;
    };
    actions.append(button);
  });
  if(!actions.children.length)actions.append(el('span','minecraft-dialog-unsupported','Sunucudan tıklanabilir bir işlem alınamadı.'));
  $('#server-dialog-hint').textContent='Bilgiler yalnızca seçtiğin sunucu düğmesine bastığında gönderilir. DUKOR şifre veya e-posta bilgilerini saklamaz.';
}
function selectPage(page) {
  state.page=page;
  $$('.tab').forEach(x=>x.classList.toggle('active',x.dataset.page===page));
  $$('.page').forEach(x=>x.classList.toggle('active',x.id==='page-'+page));
  moveTabIndicator();
  if(page==='chat')renderChat();
  if(page==='screen')renderCurrentScreen();
  if(page==='inventory')refreshInventory();
  if(page==='stats')renderStats();
  if(page==='automation')renderWorldMap();
}
async function refreshInventory() { if(!profile()){state.inventory=[];renderInventory();return;} const rows=await invoke(()=>window.dukor.inventory(state.currentId)); if(rows){state.inventory=rows;renderInventory();} }
function fillVersions() { const select=$('#profile-version'); select.replaceChildren(); VERSION_OPTIONS.forEach(v=>{const label=v==='auto'?'Otomatik algılama':(v.startsWith('26.')&&v!=='26.1'?v+' • deneysel 26.x motoru':v);const o=el('option','',label);o.value=v;select.append(o);}); }
function openProfileDialog(p=null) {
  $('#profile-form').reset();fillVersions(); $('#profile-id').value=p?p.id:'';$('#profile-dialog-title').textContent=p?'Hesap ayarları':'Yeni hesap ekle';
  $('#profile-username').value=p?p.username:'';$('#profile-auth').value=p?p.authType:'offline';$('#profile-host').value=p?p.host:'';$('#profile-port').value=String(p?p.port:25565);$('#profile-version').value=p?p.version:'auto';
  $('#proxy-enabled').checked=!!(p&&p.proxy&&p.proxy.enabled);$('#proxy-host').value=p&&p.proxy?p.proxy.host||'':'';$('#proxy-port').value=String(p&&p.proxy?p.proxy.port||1080:1080);$('#proxy-type').value=String(p&&p.proxy?p.proxy.type||5:5);$('#proxy-user').value=p&&p.proxy?p.proxy.username||'':'';$('#proxy-password').value='';$('#proxy-password').placeholder=p&&p.hasProxyPassword?'Kayıtlı parola korunur; değiştirmek için yaz':'Proxy parolası';
  $('#authme-enabled').checked=!!(p&&p.authme&&p.authme.enabled);$('#authme-mode').value=p&&p.authme?p.authme.mode||'login':'login';$('#authme-delay').value=String(p&&p.authme?p.authme.delayMs||2500:2500);$('#authme-password').value='';$('#authme-password').placeholder=p&&p.hasAuthMePassword?'Kayıtlı parola korunur; değiştirmek için yaz':'AuthMe parolası';
  $('#reconnect-enabled').checked=p&&p.reconnect?p.reconnect.enabled!==false:true;$('#reconnect-delay').value=String(p&&p.reconnect?p.reconnect.delayMs||5000:5000);$('#reconnect-max').value=String(p&&p.reconnect?p.reconnect.maxAttempts??10:10);
  $('#antiafk-enabled').checked=!!(p&&p.antiAfk&&p.antiAfk.enabled);$('#antiafk-interval').value=String(p&&p.antiAfk?p.antiAfk.intervalMs||60000:60000);$('#antiafk-jump').checked=!(p&&p.antiAfk&&p.antiAfk.jump===false);$('#antiafk-look').checked=!(p&&p.antiAfk&&p.antiAfk.look===false);$('#antiafk-sneak').checked=!!(p&&p.antiAfk&&p.antiAfk.sneak);
  $('#secret-store-note').textContent=state.secureStorageAvailable?'Proxy ve AuthMe parolaları işletim sistemi güvenli depolamasıyla şifrelenir.':'İşletim sistemi güvenli depolaması yok; parola kaydı devre dışı.';
  $('#profile-dialog').showModal();
}
function readProfile() {
  const id=$('#profile-id').value||undefined;
  return {
    ...(id?{id}:{}), username:$('#profile-username').value.trim(),authType:$('#profile-auth').value,host:$('#profile-host').value.trim(),port:Number($('#profile-port').value),version:$('#profile-version').value,
    autoHome:id?Boolean(profile(id)?.autoHome):false,
    proxy:{enabled:$('#proxy-enabled').checked,host:$('#proxy-host').value.trim(),port:Number($('#proxy-port').value),type:Number($('#proxy-type').value),username:$('#proxy-user').value.trim(),password:$('#proxy-password').value},
    authme:{enabled:$('#authme-enabled').checked,mode:$('#authme-mode').value,delayMs:Number($('#authme-delay').value),password:$('#authme-password').value},
    reconnect:{enabled:$('#reconnect-enabled').checked,delayMs:Number($('#reconnect-delay').value),maxAttempts:Number($('#reconnect-max').value)},
    antiAfk:{enabled:$('#antiafk-enabled').checked,intervalMs:Number($('#antiafk-interval').value),jump:$('#antiafk-jump').checked,look:$('#antiafk-look').checked,sneak:$('#antiafk-sneak').checked}
  };
}
async function saveProfile(event) {
  event.preventDefault();const p=readProfile();
  if(p.authType==='microsoft'&&!p.username.includes('@')){toast('Microsoft hesabı için giriş e-posta adresini kullan.','error');return;}
  if(p.authme.enabled&&!p.authme.password&&!profile(p.id)?.hasAuthMePassword){toast('AuthMe etkinse parolasını gir.','error');return;}
  if(p.proxy.enabled&&!p.proxy.host){toast('Proxy adresini yaz.','error');return;}
  const saved=await invoke(()=>window.dukor.saveProfile(p),'Hesap kaydedildi.');
  if(saved){const i=state.profiles.findIndex(x=>x.id===saved.id);if(i>=0)state.profiles[i]=saved;else state.profiles.push(saved);$('#profile-dialog').close();if(!state.currentId)state.currentId=saved.id;renderAccounts();renderSelected();}
}
async function toggleConnection(id) { const b=bot(id); if(b&&['online','connecting','logging-in','reconnecting'].includes(b.status))await invoke(()=>window.dukor.disconnect(id),'Bağlantı kesildi.');else await invoke(()=>window.dukor.connect(id),'Bağlantı isteği gönderildi.'); }
async function handleEvent(evt) {
  if(!evt||typeof evt!=='object')return;
  if(evt.type==='startup-ready'){
    $('#app').classList.remove('startup-mode');
    $('#startup-overlay').classList.add('hidden');
    return;
  }
  if(evt.type==='startup-update'){
    $('#update-title').textContent='Yeni DUKOR güncellemesi';
    $('#update-description').textContent='Sürüm '+(evt.version||'')+' bulundu. Güncellemeyi indirerek en yeni sürüme geçebilirsin.';
    $('#update-actions').classList.remove('hidden');
    return;
  }
  if(evt.type==='update-progress'){
    $('#update-progress').classList.remove('hidden');
    const percent=Math.max(0,Math.min(100,Number(evt.percent)||0));
    $('#update-progress-fill').style.width=percent+'%';
    $('#update-percent').textContent=Math.floor(percent)+'%';
    $('#update-status').textContent='Güncelleme indiriliyor...';
    $('#update-install').disabled=true;
    $('#update-install').textContent='İndiriliyor';
    return;
  }
  if(evt.type==='update-downloaded'){
    $('#update-progress').classList.remove('hidden');
    $('#update-progress-fill').style.width='100%';
    $('#update-percent').textContent='100%';
    $('#update-status').textContent='İndirme tamamlandı. Kurulum başlatılıyor...';
    $('#update-install').disabled=true;
    $('#update-close').disabled=true;
    return;
  }
  if(evt.type==='update-error'){
    $('#update-progress').classList.add('hidden');
    $('#update-title').textContent='Güncelleme indirilemedi';
    $('#update-description').textContent=evt.message||'Bir hata oluştu. İnternet bağlantını kontrol edip yeniden deneyebilirsin.';
    $('#update-install').disabled=false;
    $('#update-install').textContent='Tekrar dene';
    return;
  }
  if(evt.type==='status'||evt.type==='state'){if(evt.state)state.bots.set(evt.id,evt.state);renderAccounts();renderSelected();return;}
  if(evt.type==='log'||evt.type==='chat'){appendChat(evt.id,evt);return;}
  if(evt.type==='inventory'){if(evt.id===state.currentId){state.inventory=evt.items||[];renderInventory();}return;}
  if(evt.type==='minimap'){const current=state.bots.get(evt.id)||{};current.miniMap=evt.map||null;state.bots.set(evt.id,current);if(evt.id===state.currentId)renderWorldMap();return;}
  if(evt.type==='server-dialog'){
    state.dialogs.set(evt.id,evt.dialog);
    if(evt.id===state.currentId)selectPage('screen');
    return;
  }
  if(evt.type==='dialog-close'){
    state.dialogs.delete(evt.id);
    if(evt.id===state.currentId)renderScreenEmpty();
    return;
  }
  if(evt.type==='server-dialog-error'){if(evt.id===state.currentId)toast(evt.message||'Sunucu formu okunamadı.','error');return;}
  if(evt.type==='msa-code'){state.authUrl=evt.verificationUri;$('#device-code').textContent=evt.userCode||'--------';$('#msa-url').textContent=evt.verificationUri||'';$('#msa-dialog').showModal();}
}
async function loadState() {
  const s=await window.dukor.getState();state.profiles=s.profiles||[];state.bots=new Map((s.bots||[]).map(x=>[x.id,x]));state.settings=s.settings||state.settings;state.secureStorageAvailable=!!s.secureStorageAvailable;
  setBackground(state.settings.backgroundData);$('#background-overlay').value=Math.round((state.settings.backgroundOverlay??.72)*100);$('#connect-gap').value=String(state.settings.connectGapMs??1400);renderAccounts();selectAccount(state.profiles[0]?.id||null);requestAnimationFrame(moveTabIndicator);
}
function openSettings() { $('#background-overlay').value=Math.round((state.settings.backgroundOverlay??.72)*100);$('#connect-gap').value=String(state.settings.connectGapMs??1400);$('#theme-color').value=state.settings.accentColor||'#ff6a00';$('#queue-wait-minutes').value=String(state.settings.queueWaitMinutes??120);$('#settings-dialog').showModal(); }
function wire() {
  $('#update-close').onclick=()=>window.dukor.closeUpdate();
  $('#update-install').onclick=async()=>{
    const button=$('#update-install');
    button.disabled=true;
    button.textContent='Başlatılıyor...';
    $('#update-progress').classList.remove('hidden');
    $('#update-status').textContent='Güncelleme indirmeye hazırlanıyor...';
    try {
      const started=await window.dukor.downloadUpdate();
      if(!started){button.disabled=false;button.textContent='Tekrar dene';}
    } catch(error) {
      $('#update-title').textContent='Güncelleme başlatılamadı';
      $('#update-description').textContent=error?.message||'Güncelleme indirilemedi.';
      button.disabled=false;
      button.textContent='Tekrar dene';
      $('#update-progress').classList.add('hidden');
    }
  };
  $('#minimize-btn').onclick=()=>window.dukor.minimize();$('#maximize-btn').onclick=()=>window.dukor.maximize();$('#close-btn').onclick=()=>window.dukor.close();
  $('#add-account-btn').onclick=()=>openProfileDialog();$('#settings-btn').onclick=openSettings;
  $('#connect-all-btn').onclick=async()=>{if(!state.profiles.length){toast('Önce hesap ekle.');return;}await invoke(()=>window.dukor.connectAll(),'Toplu bağlanma kuyruğa alındı.');};
  $('#account-list').addEventListener('click',async e=>{const b=e.target.closest('button[data-action]');if(!b)return;if(b.dataset.action==='edit')openProfileDialog(profile(b.dataset.id));else await toggleConnection(b.dataset.id);});
  $('#selected-connect-btn').onclick=()=>state.currentId&&toggleConnection(state.currentId);
  $('#selected-delete-btn').onclick=async()=>{const p=profile();if(!p||!confirm(p.username+' hesabını silmek istiyor musun?'))return;const ok=await invoke(()=>window.dukor.deleteProfile(p.id),'Hesap silindi.');if(ok!==null){state.profiles=state.profiles.filter(x=>x.id!==p.id);state.bots.delete(p.id);state.logs.delete(p.id);state.dialogs.delete(p.id);selectAccount(state.profiles[0]?.id||null);}};
  $('#auto-home-toggle').onchange=async e=>{const p=profile();if(!p)return;const saved=await invoke(()=>window.dukor.saveProfile({...p,autoHome:e.target.checked}));if(saved){const i=state.profiles.findIndex(x=>x.id===saved.id);if(i>=0)state.profiles[i]=saved;renderAccounts();}};
  $('#tpa-btn').onclick=()=>{const target=$('#player-target').value.trim();if(!target){toast('TPA için oyuncu adı yaz.');return;}sendQuick('/tpa '+target);};
  $('#sethome-btn').onclick=()=>sendQuick('/sethome');$('#home-btn').onclick=()=>sendQuick('/home');
  $$('.tab').forEach(x=>x.onclick=()=>selectPage(x.dataset.page));window.addEventListener('resize',moveTabIndicator);
  $('#chat-form').onsubmit=async e=>{e.preventDefault();const msg=$('#chat-input').value.trim();if(!msg||!state.currentId)return;const sent=await invoke(()=>window.dukor.send(state.currentId,msg));if(sent!==null)$('#chat-input').value='';};
  $('#send-all-btn').onclick=async()=>{const msg=$('#chat-input').value.trim();if(!msg){toast('Önce mesaj yaz.');return;}const result=await invoke(()=>window.dukor.sendAll(msg),'Bağlı hesaplara gönderildi.');if(result)$('#chat-input').value='';};
  $('#chat-filter').oninput=renderChat;$('#clear-chat-btn').onclick=()=>{state.logs.set(state.currentId,[]);renderChat();};
  $('#profile-form').onsubmit=saveProfile;
  $$('[data-close]').forEach(b=>b.onclick=()=>$('#'+b.dataset.close).close());
  $('#proxy-enabled').onchange=()=>$('#proxy-fields').style.opacity=$('#proxy-enabled').checked?'1':'.45';
  $('#authme-enabled').onchange=()=>$('#authme-fields').style.opacity=$('#authme-enabled').checked?'1':'.45';
  $('#settings-form').onsubmit=async e=>{e.preventDefault();const settings={backgroundOverlay:Number($('#background-overlay').value)/100,connectGapMs:Number($('#connect-gap').value),accentColor:$('#theme-color').value,queueWaitMinutes:Number($('#queue-wait-minutes').value)};const saved=await invoke(()=>window.dukor.saveSettings(settings),'Ayarlar kaydedildi.');if(saved){state.settings={...state.settings,...saved};setBackground(state.settings.backgroundData);$('#settings-dialog').close();}};
  $('#background-overlay').oninput=e=>{state.settings.backgroundOverlay=Number(e.target.value)/100;setBackground(state.settings.backgroundData);};
  $('#theme-color').oninput=e=>applyAccentColor(e.target.value);
  $('#settings-dialog').addEventListener('close',()=>applyAccentColor(state.settings.accentColor||'#ff6a00'));
  $('#choose-background-btn').onclick=async()=>{const r=await invoke(()=>window.dukor.chooseBackground());if(r){state.settings.backgroundPath=r.path;state.settings.backgroundData=r.dataUrl;setBackground(r.dataUrl);}};
  $('#clear-background-btn').onclick=async()=>{const ok=await invoke(()=>window.dukor.clearBackground());if(ok){state.settings.backgroundPath=null;state.settings.backgroundData=null;setBackground(null);}};
  $('#run-script-btn').onclick=async()=>{if(!state.currentId){toast('Önce hesap seç.');return;}const r=await invoke(()=>window.dukor.runScript(state.currentId,$('#script-editor').value));if(r)toast(r.count+' komut çalıştırıldı.','success');};
  $('#stop-script-btn').onclick=()=>state.currentId&&invoke(()=>window.dukor.stopScript(state.currentId),'Script durduruldu.');
  $$('[data-move]').forEach(b=>b.onclick=()=>state.currentId&&invoke(()=>window.dukor.action(state.currentId,'move',b.dataset.move)));
  $('#jump-btn').onclick=()=>state.currentId&&invoke(()=>window.dukor.action(state.currentId,'jump'));
  $('#sneak-toggle').onchange=e=>state.currentId&&invoke(()=>window.dukor.action(state.currentId,'sneak',e.target.checked));
  $('#open-ms-btn').onclick=()=>state.authUrl&&invoke(()=>window.dukor.openVerification(state.authUrl));
  document.addEventListener('keydown',e=>{if(e.key==='Escape')$$('dialog[open]').forEach(d=>d.close());});
}
async function sendQuick(message){if(!state.currentId){toast('Önce hesap seç.');return;}await invoke(()=>window.dukor.send(state.currentId,message),message+' gönderildi.');}
(async()=>{wire();window.dukor.onEvent(handleEvent);fillVersions();await loadState();setInterval(()=>{renderStats();renderQueueInfo();},1000);})().catch(e=>toast('Dukor açılamadı: '+e.message,'error'));
