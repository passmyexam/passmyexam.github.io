// Only visible text records enter the plan. Do not execute macros or follow embedded URLs.
const Extract = (() => {
  const maxBytes = 40 * 1024 * 1024;
  const maxText = 1500000;
  const error = message => { throw new Error(message); };
  const ext = name => name.split('.').pop().toLowerCase();
  function unpack(bytes, keep) {
    let total = 0;
    return fflate.unzipSync(bytes, {filter: entry => {
      if (!keep.test(entry.name)) return false;
      total += entry.originalSize;
      if (entry.originalSize > 12000000 || total > 56000000) error('文档解压后过大，请拆成较小的文件。');
      return true;
    }});
  }
  function xml(bytes) {
    if (!bytes) error('缺少文档内容，请重新导出文件。');
    const raw = new TextDecoder().decode(bytes);
    if (/<!DOCTYPE/i.test(raw)) error('不支持带外部定义的文档。');
    const tree = new DOMParser().parseFromString(raw, 'application/xml');
    if (tree.querySelector('parsererror')) error('文档内容损坏，请重新导出。');
    return tree;
  }
  const elements = (node, tag) => Array.from(node.getElementsByTagNameNS('*', tag));
  function paragraphs(tree) {
    return elements(tree, 'p').map(p => elements(p, 't').map(t => t.textContent).join('').trim()).filter(Boolean);
  }
  function office(bytes, type) {
    if (type === 'docx') {
      const files = unpack(bytes, /^word\/document\.xml$/);
      return paragraphs(xml(files['word/document.xml'])).map((text,i)=>({label:'段落 '+(i+1),text}));
    }
    const files = unpack(bytes, /^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/slide\d+\.xml)$/);
    const rels = new Map(elements(xml(files['ppt/_rels/presentation.xml.rels']), 'Relationship')
      .filter(r=>r.getAttribute('TargetMode')!=='External')
      .map(r=>[r.getAttribute('Id'), r.getAttribute('Target')]));
    const slides = elements(xml(files['ppt/presentation.xml']), 'sldId');
    return slides.map((s,i)=>{
      const id=Array.from(s.attributes).find(a=>a.localName==='id' && a.namespaceURI)?.value;
      const path = (rels.get(id)||'').replace(/^\/?ppt\//,'').replace(/^\.\//,'');
      if(!/^slides\/slide\d+\.xml$/.test(path)) error('无法确认幻灯片顺序，请重新导出。');
      return {label:'幻灯片 '+(i+1), text:paragraphs(xml(files['ppt/'+path])).join('\n')};
    });
  }
  // MS-PPT: reconstruct the active persistence directory, ignoring deleted generations.
  function legacy(bytes) {
    const file=CFB.read(bytes,{type:'array'});
    const stream=name=>{
      const content=CFB.find(file,'/'+name)?.content;
      if(!content) error('无法读取旧版 PPT，请另存为 PPTX。');
      return new DataView(new Uint8Array(content).buffer);
    };
    const data=stream('PowerPoint Document'), user=stream('Current User');
    const u32=p=>data.getUint32(p,true), u16=p=>data.getUint16(p,true);
    const fail=()=>error('旧版 PPT 格式异常或已加密，请另存为 PPTX。');
    function record(p,limit=data.byteLength){
      if(!Number.isInteger(p)||p+8>limit) fail();
      const end=p+8+u32(p+4);
      if(end>limit) fail();
      return {type:u16(p+2),flags:u16(p),start:p+8,end};
    }
    function children(parent,fn) {
      for(let p=parent.start;p<parent.end;){
        const rec=record(p,parent.end);
        fn(rec); p=rec.end;
      }
    }
    const refs=new Map();
    let docId, edits=0;
    for(let p=user.getUint32(16,true);p;){
      const edit=record(p);
      if(edit.type!==4085||++edits>4096) fail();
      docId ??= u32(edit.start+16);
      const dir=record(u32(edit.start+12));
      if(dir.type!==6002) fail();
      for(let j=dir.start;j<dir.end;){
        const header=u32(j), first=header&0xfffff, count=header>>>20;
        j+=4;
        if(j+count*4>dir.end||refs.size>100000) fail();
        for(let k=0;k<count;k++,j+=4) if(!refs.has(first+k)) refs.set(first+k,u32(j));
      }
      const prev=u32(edit.start+8);
      if(prev>=p) fail();
      p=prev;
    }
    const slides=[];
    function readText(r,lines,depth=0){
      if(depth>40) fail();
      if(r.type===4000||r.type===4008){
        const part=new Uint8Array(data.buffer,r.start,r.end-r.start);
        const text=new TextDecoder(r.type===4000?'utf-16le':'windows-1252').decode(part).replace(/\r/g,'\n').trim();
        if(text) lines.add(text);
      } else if((r.flags&15)===15||r.type===0xf00d) children(r,c=>readText(c,lines,depth+1));
    }
    children(record(refs.get(docId)),list=>{
      if(list.type!==4080||list.flags>>>4!==0) return;
      let current;
      children(list,r=>{
        if(r.type===1011){
          current=new Set();slides.push(current);
          const slide=record(refs.get(u32(r.start)));
          if(slide.type!==1006 || slides.length>2000) fail();
          readText(slide,current);
        }else if(current) readText(r,current);
      });
    });
    return slides.map((s,i)=>({label:'幻灯片 '+(i+1),text:[...s].join('\n')}));
  }
  async function pdf(bytes){
    if(location.protocol==='file:') error('PDF 解析需要通过网站打开，或将文字另存为 TXT。');
    const lib=await import('./vendor/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',document.baseURI).href;
    const task=lib.getDocument({data:bytes,isEvalSupported:false,useSystemFonts:true,disableAutoFetch:true,
      cMapUrl:new URL('./vendor/cmaps/',document.baseURI).href,cMapPacked:true});
    try{
      const doc=await task.promise, pages=[];
      if(doc.numPages>1200) error('PDF 超过 1200 页，请拆分。');
      let length=0;
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i);
        const content=await page.getTextContent();
        const text=content.items.map(t=>t.str?(t.str+(t.hasEOL?'\n':' ')):'').join('').trim();
        if((length+=text.length)>maxText) error('正文过长，请拆分。');
        pages.push({label:'第 '+i+' 页',text}); page.cleanup();
      }
      return pages;
    }finally{await task.destroy();}
  }
  async function read(file){
    const type=ext(file.name);
    if(!['pptx','ppt','pdf','docx','txt','md'].includes(type)) error('不支持此格式。');
    if(!file.size) error('文件为空。');
    if(file.size>maxBytes) error('单个文件不能超过 40 MB。');
    const bytes=new Uint8Array(await file.arrayBuffer());
    let pages;
    try {
      if(type==='pdf') pages=await pdf(bytes);
      else if(type==='ppt') pages=legacy(bytes);
      else if(type==='pptx'||type==='docx') pages=office(bytes,type);
      else {
        const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
        if(raw.includes('\0')) error('请上传 UTF-8 纯文本。');
        pages=raw.split(/\r?\n\s*\r?\n/).map((text,i)=>({label:'段落 '+(i+1),text:text.trim()}));
      }
    }catch(e){
      if(/[\u4e00-\u9fff]/.test(e.message)) throw e;
      error('读取失败，请检查格式、密码或文件完整性。');
    }
    const count=pages.length;
    pages.forEach((page,position)=>page.position=position);
    pages=pages.filter(p=>p.text.trim());
    if(!pages.length) error('没有可提取的文字。图片或扫描件请先做 OCR。');
    const size=pages.reduce((sum,p)=>sum+p.text.length,0);
    if(size>maxText||pages.length>15000) error('正文过长，请拆分后导入。');
    return {name:file.name,type,pages,size,missing:count-pages.length,
      role:/syllab|课程大纲|教学大纲|考试范围/i.test(file.name)?'syllabus':'material'};
  }
  return {read,legacy};
})();
if(typeof module!=='undefined') module.exports=Extract;
