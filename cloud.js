// Keep guest work local. Account sessions run in the organization's account
// page, which embeds the existing workspace and its same-origin API together.
const Vault=(()=>{
  const account='https://passmyexam.github.io/account.html';
  function open(hash){
    if(!files.length&&!busy&&!plan&&!$('#goal').value.trim()){
      location.assign(account+hash);
      return;
    }
    show('登录与云端存档',
      '<p>当前的课件和复习进度会留在这个标签页。你可以先导出任务包或下载复习结果。</p>'+
      '<p>如需云端存档，请在新标签页中登录，再添加课件并确认保存。</p>'+
      '<div class="actions"><button class="link" data-act="close">继续本次复习</button>'+
      '<a class="link" href="'+account+hash+'" target="_blank" rel="noopener noreferrer">打开账号工作台</a></div>');
  }
  $('#vault').onclick=()=>open('#login');
  $('#saveOutline').onclick=()=>open('#cloud');
  function accountLink(){
    const hash=location.hash;
    if(!['#login','#register','#cloud'].includes(hash))return;
    history.replaceState(null,'',location.pathname+location.search);
    open(hash);
  }
  window.addEventListener('hashchange',accountLink);
  accountLink();
  return {save:()=>open('#cloud')};
})();
