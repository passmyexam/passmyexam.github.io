const glyph={
 rail:'M3 5Q3 3 5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19Z M9 3V21',
 history:'M3 4V10H9M3 10a9 9 0 1 1 1 7M12 7V12L15 14',
 plus:'M5 12H19M12 5V19',
 sun:'M12 7a5 5 0 1 0 0 10a5 5 0 0 0 0-10M12 2V4M12 20V22M2 12H4M20 12H22M5 5L6.5 6.5M17.5 17.5L19 19M5 19L6.5 17.5M17.5 6.5L19 5',
 moon:'M21 14A9.5 9.5 0 0 1 10 3a9.5 9.5 0 1 0 11 11Z',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2q-2 1-2 3M12 17h.01',
 edit:'M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M9 15l1-4L19 2l3 3-9 9Z',
 close:'M6 6l12 12M18 6 6 18',trash:'M3 6h18M5 6l1 15h12l1-15M9 6V3h6v3M10 10v7m4-7v7',
 download:'M12 3v12M7 10l5 5 5-5M3 15v6h18v-6',
 text:'M5 2h10l4 4v16H5zM9 10h6m-6 4h6m-6 4h4',
 check:'M4 12l5 5L20 6'
};
const $=s=>document.querySelector(s);
const action=name=>$('[data-act="'+name+'"]');
const svg=name=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyph[name]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=svg(el.dataset.icon));
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>n.toLocaleString('zh-CN');
const button=(act,text,cls='link')=>`<button data-act="${act}" class="${cls}">${text}</button>`;
const dialog=$('dialog');
let files=[], plan=null, busy=false, errors=[], timer;
const roles=Planner.roles;
function discardPlan(){
  plan=null;
  $('#instruction').value='';
  document.querySelectorAll('#review>details').forEach(d=>d.open=false);
  for(const selector of ['#index','#summary','#jobs']) $(selector).replaceChildren();
}
function say(text){
  $('#live').textContent=text;clearTimeout(timer);
  timer=setTimeout(()=>$('#live').textContent='',3500);
}
function show(title,html){
  $('#dialogTitle').textContent=title;$('#body').innerHTML=html;
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
function status(){
  const have=files.length>0;
  const ready=files.some(f=>f.role==='material');
  $('#count').textContent=busy?'正在读取…':have?files.length+' 个文件':'';
  $('#drop').disabled=busy;
  action('plan').disabled=busy||!ready;
  action('plan').title=busy?'正在读取课件':ready?'查看复习计划':'请先添加课件';
  $('#hint').textContent=have&&!ready?'请再添加课件，大纲只用于核对考试范围。':have?
    '点击文件名可核对原文。图片和扫描件需先转为文字。':
    '可直接拖入 PPT、PPTX、PDF、DOCX、TXT 或 MD 文件，单个不超过 40 MB';
  action('reset').hidden=!(have||errors.length||$('#goal').value);
  action('reset').disabled=busy;
  $('#current').hidden=!have;
  $('#shortcuts').innerHTML=files.map((f,i)=>button('read:'+i,svg('text')+'<span>'+esc(f.name)+'</span>','shortcut')).join('');
}
function sidebar(open){
  document.body.classList.toggle('navOpen',open);
  document.body.classList.toggle('navClosed',!open);
  (open?action('collapse'):action('expand')).focus();
}
function theme(light){
  document.documentElement.classList.toggle('light',light);
  action('theme').querySelector('i').innerHTML=svg(light?'moon':'sun');
  action('theme').querySelector('span').textContent=light?'深色模式':'浅色模式';
}
function renderFiles(){
  status();
  $('#fileList').innerHTML=files.map((f,i)=>`<div class="file">
    <button data-act="read:${i}" class="filename"><span class="type ${f.type}">${f.type.toUpperCase()}</span>
    <span><b>${esc(f.name)}</b><small>${f.pages.length} ${units(f)} · ${fmt(f.size)} 字符${f.missing?' · '+f.missing+' 处无文字':''}</small></span></button>
    <select aria-label="${esc(f.name)} 的用途" data-index="${i}" ${busy?'disabled':''}>${Object.entries(roles).map(([v,label])=>`<option value="${v}" ${v===f.role?'selected':''}>${label}</option>`).join('')}</select>
    <button data-act="remove:${i}" class="remove" aria-label="移除 ${esc(f.name)}" ${busy?'disabled':''}>${svg('close')}</button></div>`).join('');
  $('#alerts').innerHTML=errors.map(e=>'<p>'+esc(e)+'</p>').join('');

}
function units(f){return ['txt','md','docx'].includes(f.type)?'段':'页';}
async function ingest(incoming){
  if(busy||!incoming.length||$('#workspace').hidden) return;
  busy=true; errors=[]; discardPlan(); renderFiles();
  try{
    for(const file of incoming){
      if(files.length>=20){errors.push('一次最多保留 20 个文件。');break;}
      if(files.some(f=>f.name===file.name)){errors.push(file.name+' 已存在，请先移除或重命名。');continue;}
      try{
        const data=await Extract.read(file);
        if(files.reduce((n,f)=>n+f.size,0)+data.size>3000000) throw Error('工作区文字总量超过 300 万字符，请分批导入。');
        files.push(data);
      }catch(e){errors.push(file.name+' · '+e.message);}
    }
  }finally{busy=false;renderFiles();$('#files').value='';}
}
$('#files').onchange=e=>ingest([...e.target.files]);
for(const type of ['dragenter','dragover','dragleave','drop']) document.addEventListener(type,e=>{
  e.preventDefault();
  $('.composer').classList.toggle('drag',type==='dragover'||type==='dragenter');
  if(type==='drop'&&!$('dialog[open]')) ingest([...e.dataTransfer.files]);
});
$('#goal').oninput=()=>{
  $('#length').hidden=$('#goal').value.length<700;
  $('#length').textContent=$('#goal').value.length+' / 800';
  action('reset').hidden=!(files.length||errors.length||$('#goal').value);
  discardPlan();
};
$('#fileList').onchange=e=>{
  if(!e.target.matches('select'))return;
  files[Number(e.target.dataset.index)].role=e.target.value;discardPlan();status();
};
function openPage(i,j=0){
  const f=files[i],p=f.pages[j];
  show(f.name,`<div class="pager"><select aria-label="原文位置" id="jump">${f.pages.map((q,n)=>`<option value="${n}" ${j===n?'selected':''}>${esc(q.label)}</option>`).join('')}</select>
    <div>${j?button('page:'+i+':'+(j-1),'上一处'):''} ${j<f.pages.length-1?button('page:'+i+':'+(j+1),'下一处'):''}</div></div><pre>${esc(p.text)}</pre>`);
  $('#jump').onchange=e=>openPage(i,Number(e.target.value));
}
function span(c){
  const first=c.parts[0].label,last=c.parts.at(-1).label;
  return first===last?first:first+' 至 '+last;
}
function openChunk(index){
  const c=plan.chunks[index];
  show(c.id+' · '+c.name,c.parts.map(p=>`<div class="piece">${button('page:'+c.fileIndex+':'+p.pageIndex,esc(p.label)+' · 查看原文')}<pre>${esc(p.text)}</pre></div>`).join(''));
}
function review(){
  if(!files.some(f=>f.role==='material')||busy)return;
  plan??=Planner.build(files,$('#goal').value);
  $('#workspace').hidden=true;$('#review').hidden=false;
  $('#summary').textContent=files.length+' 个文件 · '+plan.chunks.length+' 个资料块 · '+plan.tasks.length+' 个任务 · '+plan.units.length+' 份章节卷 · 1 份综合卷';
  $('#instruction').value=plan.instruction;
  $('#index').innerHTML=files.map((f,i)=>`<div class="source"><strong>${esc(f.name)}</strong><small>${roles[f.role]} · ${fmt(f.size)} 字符</small>${plan.chunks.map((c,n)=>i===c.fileIndex?button('chunk:'+n,`<b>${c.id}</b> ${span(c)}`,'chunk'):'').join('')}</div>`).join('');
  const scope=plan.chunks.filter(c=>c.role==='syllabus').length;
  const study=plan.chunks.length-scope;
  $('#jobs').innerHTML=[
    ['指令改写','已生成本地草稿，运行时由本地模型改写。'],
    ['大纲 Agent',scope?scope+' 个大纲块。只提取明确的范围和评分要求。':'已跳过。没有上传大纲，不推断考试范围。'],
    ['资料 Agent',study?study+' 个独立任务。每块最多 10 页，讲解考点与原题，生成变式和专项题。':'没有课件，仅处理大纲明确列出的内容。'],
    ['汇总 Agent','每份课件按最多 10 块划分复习单元，分别出章节卷，最后生成综合卷。分组可能与课程章节不同。']
  ].map(([name,detail])=>`<div class="job"><b>${name}</b><p>${detail}</p></div>`).join('');
  const names=Planner.names;
  const detail=plan.tasks.map(t=>{
    const idx=plan.chunks.findIndex(c=>c.id===t.source);
    const source=plan.chunks[idx];
    const link=source?button('chunk:'+idx,esc(source.name)+' · '+t.source):'';
    return `<li><b>${t.id}　${names[t.role]}</b>${link}<small>${t.dependsOn.length?'依赖任务　'+t.dependsOn.join('、'):'输入　复习目标与指令草稿'}</small></li>`;
  }).join('');
  $('#jobs').insertAdjacentHTML('beforeend',`<details><summary>查看 ${plan.tasks.length} 个任务的输入与依赖</summary><ol class="taskList">${detail}</ol></details>`);
  $('#planTitle').focus();window.scrollTo(0,0);
}
function download(){
  if(!plan||!plan.instruction.trim()){say('请填写或恢复指令草稿。');$('#instruction').closest('details').open=true;$('#instruction').focus();return;}
  const url=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='AI4Examination-plan.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),15000);say('任务包包含资料原文，请妥善保管。');
}
$('#instruction').oninput=e=>{if(plan)plan.instruction=e.target.value;};
document.addEventListener('click',e=>{
  const el=e.target.closest('button[data-act]');if(!el||el.disabled)return;
  const [act,x,y]=el.dataset.act.split(':');const i=Number(x);
  if(el.closest('#rail')&&window.innerWidth<=740&&!['theme','collapse'].includes(act))sidebar(false);
  switch(act){
    case 'expand':sidebar(true);break;
    case 'collapse':sidebar(false);break;
    case 'theme':theme(!document.documentElement.classList.contains('light'));break;
    case 'archives':$('#vault').click();break;
    case 'new':
      if(action('reset').hidden)$('#goal').focus();
      else action('reset').click();
      break;
    case 'browse':$('#files').click();break;
    case 'remove':files.splice(i,1);errors=[];discardPlan();renderFiles();break;
    case 'read':openPage(i);break;
    case 'page':openPage(i,Number(y));break;
    case 'chunk':openChunk(i);break;
    case 'close':dialog.close();break;
    case 'help':show('使用说明','<h3>添加自己的课程资料</h3><p>点击「添加课件」或直接拖入文件，支持 PPT、PPTX、PDF、DOCX、TXT 和 MD。一次最多 20 个文件，单个不超过 40 MB。课件和大纲可一起上传，点击文件名逐页核对提取出的文字。扫描件请先进行文字识别。</p><h3>核对复习计划</h3><p>复习侧重可以留空。点击「查看计划」，再启动分析。每块最多 10 页或 4,000 个字符，文字密集时会提前拆分。每份课件按最多 10 块组成复习单元。可编辑指令、查看资料块与任务分工，导出包含原文的 JSON 任务包。选择启动本地分析后，浏览器会下载模型并在本机逐块分析。每次都整理考点、例题与变式、专项练习、章节卷和综合卷。没有原题时会注明。点击结果中的来源编号可查看原文。</p><h3>访客与个人账号</h3><p>访客无需注册即可上传、分析和下载。需要云端存档时，请先在页首登录或注册，再添加课件。访客工作台里的资料会保留在原标签页，不会自动转入账号。刷新或关闭页面后会清除本机的复习内容和登录状态。</p><h3>本机与云端存档</h3><p>原始文件留在本机。只有手动确认保存才会上传计划摘要或复习结果，内容可能包含文件名、原题与解析。清空本地工作区不会删除云端记录。打开「我的存档」可查看、下载或删除已保存的内容。</p>');break;
    case 'reset':show('清空工作区？','<p>将移除本页的文件、复习目标和复习计划。电脑上的原文件不会受影响。</p><div class="actions">'+button('close','取消')+button('confirm','确认清空','primary')+'</div>');break;
    case 'confirm':dialog.close();if(!$('#review').hidden)action('back').click();files=[];errors=[];$('#goal').value='';$('#goal').oninput();renderFiles();$('#goal').focus();break;
    case 'plan':review();break;
    case 'back':$('#workspace').hidden=false;$('#review').hidden=true;action('plan').focus({preventScroll:true});window.scrollTo(0,0);break;
    case 'restore':$('#instruction').value=plan.instruction=Planner.build(files,$('#goal').value).instruction;break;
    case 'export':download();break;
  }
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('dialog[open]')&&document.body.classList.contains('navOpen'))sidebar(false);
  if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&e.target===$('#goal'))action('plan').click();
});
dialog.onclose=()=>{$('#body').replaceChildren();$('#dialogTitle').textContent='';};
renderFiles();
