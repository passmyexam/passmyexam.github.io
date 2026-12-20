// GitHub Pages hosts the workspace. Passwords, sessions and stored records
// remain in the account panel on its separate HTTPS origin.
const Vault=(()=>{
  const host='https://ai4examination.smart-frost-8889.chatgpt.site';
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
  let ready=false, pending=null, timer;
  function post(data){frame.contentWindow.postMessage(data,host);}
  function send(){
    if(!sheet.open||!pending||!ready)return;
    clearTimeout(timer);
    wait.hidden=true;
    frame.hidden=false;
    const {action,kind,id}=pending;
    post({action,kind,id,light:document.documentElement.classList.contains('light')});
  }
  function open(action,kind,payload){
    pending={action,kind,payload,id:crypto.randomUUID()};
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
    if(e.origin!==host||e.source!==frame.contentWindow||!e.data)return;
    const {action,id}=e.data;
    if(action==='ready'){ready=true;send();return;}
    if(action==='state'){
      $('#vault span').textContent=e.data.active?'我的存档':'登录 / 注册';
      $('#guestHint').textContent=e.data.active?'已登录，保存后可在「我的存档」查看。':'访客刷新后不保留记录，登录后可保存。';
      return;
    }
    if(!sheet.open||!pending||id!==pending.id)return;
    if(action==='close')close();
    if(action==='size'&&Number.isFinite(e.data.height))
      frame.height=String(Math.max(180,Math.min(850,e.data.height+4)));
    if(action==='confirmed'&&pending.action==='save'&&pending.payload){
      post({action:'payload',id,payload:pending.payload});
      pending.payload=null;
    }
  });
  $('#vault').onclick=()=>open('library');
  $('#saveOutline').onclick=()=>open('save','plan',{sources:sources(),tasks:plan.tasks.length,units:plan.units.length});
  if(['#login','#register','#cloud'].includes(location.hash))open(location.hash==='#register'?'register':'library');
  return {sources,save:(kind,payload)=>open('save',kind,payload)};
})();
