// The account UI alone handles credentials. Forward only the current request
// and the explicitly confirmed save between these two trusted windows.
const workspace='https://passmyexam.github.io';
const accounts='https://ai4examination.smart-frost-8889.chatgpt.site';
const owner=window.opener;
const frame=document.querySelector('iframe');
const statusText=document.querySelector('#status');
const tellOwner=message=>owner.postMessage(message,workspace);
const tellPanel=message=>frame.contentWindow.postMessage(message,accounts);
let request=null, confirmed=false;

function connect(){
  const timer=setTimeout(()=>{
    statusText.textContent='暂时无法连接。请刷新本页重试，或返回复习并下载结果。';
  },12000);
  document.querySelector('#back').onclick=()=>owner.focus();
  window.addEventListener('message',event=>{
    if(!event.data)return;
    const {action,id,kind}=event.data;
    if(event.source===owner&&event.origin===workspace){
      if(action==='disconnect'){window.close();return;}
      if(action==='payload'&&confirmed&&request?.id===id){
        confirmed=false;
        tellPanel({action,id,payload:event.data.payload});
      }
      if(!id||!['library','register','save'].includes(action))return;
      if(action==='save'&&!['plan','review'].includes(kind))return;
      request={action,id,kind,light:event.data.light===true};
      confirmed=false;
      frame.hidden=false;
      tellPanel(request);
      return;
    }
    if(event.source!==frame.contentWindow||event.origin!==accounts)return;
    if(action==='ready'){
      clearTimeout(timer);
      statusText.textContent='请保留此窗口，关闭后需重新登录。';
      tellOwner({action});
    }
    if(action==='state')tellOwner({action,active:event.data.active===true});
    if(action==='size'&&Number.isFinite(event.data.height)){
      frame.height=String(Math.max(180,Math.min(850,event.data.height+4)));
    }
    if(!request||id!==request.id)return;
    if(action==='confirmed'&&request.action==='save'){
      confirmed=true;
      tellOwner({action,id});
    }
    if(action==='close'){
      request=null;
      confirmed=false;
      frame.hidden=true;
      tellOwner({action,id});
      owner.focus();
    }
  });
  frame.src=accounts+'/api/account-panel';
}

if(location.origin==='https://dearsisi.github.io'&&window===window.top&&owner)connect();
else location.replace('./#login');
