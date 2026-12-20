// GitHub Pages hosts the workspace. Passwords, sessions and stored records
// remain in the account panel on its separate HTTPS origin.
const Vault=(()=>{
  const host='https://ai4examination.smart-frost-8889.chatgpt.site';
  // The account service permits framing only by the original Pages origin.
  // The mirror opens that trusted site in a separate, user-initiated window.
  const mirror=location.origin==='https://passmyexam.github.io';
  const destination=mirror?'https://dearsisi.github.io':host;
  const sources=()=>plan.chunks.map(c=>c.id+' · '+c.name+' · '+span(c));
  const sheet=document.createElement('dialog');
  sheet.id='accountSheet';
  sheet.setAttribute('aria-label','个人账号与存档');
  sheet.innerHTML='<div class="panelWait"><p role="status">正在连接个人存档…</p><button type="button" class="link">关闭</button></div>';
  const wait=sheet.firstChild;
  const frame=document.createElement('iframe');
  frame.title='登录、注册与个人存档';
  frame.referrerPolicy='no-referrer';
  frame.hidden=true;
  sheet.append(frame);
  document.body.append(sheet);
  let ready=false, pending=null, timer, popup=null, monitor;
  const peer=()=>mirror?popup:frame.contentWindow;
  function post(data){peer()?.postMessage(data,destination);}
  function send(){
    if(!pending||!ready)return;
    clearTimeout(timer);
    wait.hidden=true;
    if(!mirror)frame.hidden=false;
    const {action,kind,id}=pending;
    post({action,kind,id,light:document.documentElement.classList.contains('light')});
  }
  function setActive(active){
    $('#vault span').textContent=active?'我的存档':'登录 / 注册';
    $('#guestHint').textContent=active?'已登录，保存后可在「我的存档」查看。':'访客刷新后不保留记录，登录后可保存。';
  }
  function launch(){
    if(popup&&!popup.closed){popup.focus();send();return;}
    ready=false;
    popup=window.open(destination+'/ExaminationHelper/account.html','_blank','popup,width=510,height=740');
    if(!popup){promptAccount();return;}
    clearInterval(monitor);
    monitor=setInterval(()=>{
      if(!popup.closed)return;
      clearInterval(monitor);
      popup=null;
      pending=null;
      ready=false;
      setActive(false);
    },800);
  }
  function promptAccount(){
    show('个人账号与存档','<p>登录和存档会在独立窗口中打开。请允许弹出窗口，并在使用期间保持窗口打开。</p><div class="actions"><button class="primary" id="openAccount">打开账号窗口</button></div>');
    $('#openAccount').onclick=()=>{dialog.close();launch();};
  }
  function open(action,kind,payload){
    pending={action,kind,payload,id:crypto.randomUUID()};
    if(mirror){
      if(navigator.userActivation?.isActive)launch();
      else promptAccount();
      return;
    }
    if(!sheet.open)sheet.showModal();
    if(ready){send();return;}
    wait.hidden=false;
    frame.hidden=true;
    wait.firstChild.textContent='正在连接个人存档…';
    frame.src=host+'/api/account-panel';
    clearTimeout(timer);
    timer=setTimeout(()=>{
      wait.firstChild.textContent='暂时无法连接个人存档。请稍后重试，或先下载本次结果。';
    },12000);
  }
  function close(){
    clearTimeout(timer);
    pending=null;
    if(ready)post({action:'dismiss'});
    if(sheet.open)sheet.close();
  }
  sheet.addEventListener('cancel',e=>{e.preventDefault();close();});
  wait.lastChild.onclick=close;
  window.addEventListener('message',e=>{
    if(e.origin!==destination||!peer()||e.source!==peer()||!e.data)return;
    const {action,id}=e.data;
    if(action==='ready'){ready=true;send();return;}
    if(action==='state'){
      setActive(e.data.active);
      return;
    }
    if(!pending||id!==pending.id)return;
    if(action==='close')close();
    if(action==='size'&&Number.isFinite(e.data.height))
      frame.height=String(Math.max(180,Math.min(850,e.data.height+4)));
    if(action==='confirmed'&&pending.action==='save'&&pending.payload){
      post({action:'payload',id,payload:pending.payload});
      pending.payload=null;
    }
  });
  if(mirror)window.addEventListener('pagehide',()=>{if(popup&&!popup.closed)post({action:'disconnect'});});
  $('#vault').onclick=()=>open('library');
  $('#saveOutline').onclick=()=>open('save','plan',{sources:sources(),tasks:plan.tasks.length,units:plan.units.length});
  if(['#login','#register','#cloud'].includes(location.hash))open(location.hash==='#register'?'register':'library');
  return {sources,save:(kind,payload)=>open('save',kind,payload)};
})();
