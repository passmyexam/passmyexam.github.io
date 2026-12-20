// The hosted workspace keeps its credentials, session and saves on one origin.
// Never pass a user-provided URL, file, query string or token into the frame.
const app=new URL('https://ai4examination.smart-frost-8889.chatgpt.site/');
app.hash=['#register','#cloud','#login'].includes(location.hash)?location.hash:'#login';
const frame=document.querySelector('iframe');
const icon=new Image();
icon.referrerPolicy='no-referrer';
function loaded(element){
  return new Promise((resolve,reject)=>{
    element.onload=resolve;
    element.onerror=reject;
  });
}
// An iframe can fire load even on a network error. Check a public asset too.
let timer;
const timeout=new Promise((_,reject)=>{timer=setTimeout(reject,15000);});
Promise.race([Promise.all([loaded(frame),loaded(icon)]),timeout]).then(()=>{
  document.querySelector('main').hidden=true;
  frame.hidden=false;
},()=>{
  document.querySelector('#status').textContent='暂时无法连接账号工作台。请重试，或先使用访客工作台。';
  document.querySelector('#retry').hidden=false;
}).finally(()=>clearTimeout(timer));
icon.src=new URL('mark.svg',app).href;
frame.src=app.href;
