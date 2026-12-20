// Provider-neutral plan. No SDK, credentials, remote endpoints or sample content.
const Planner = (() => {
  const roles = {syllabus:'课程大纲',material:'课程资料'};
  const limit=4000;
  function chunkFiles(files) {
    const result=[];
    files.forEach((file,fileIndex)=>{
      let block, windowIndex;
      const paged=['ppt','pptx','pdf'].includes(file.type);
      file.pages.forEach((page,pageIndex)=>{
        // Keep original ten-page windows even if extraction skipped empty slides.
        const next=Math.floor((page.position??pageIndex)/10);
        if(paged && next!==windowIndex){ block=null; windowIndex=next; }
        let rest=page.text;
        if(block && rest.length<=limit && block.length+rest.length>limit) block=null;
        while(rest){
          if(!block || block.length>=limit || block.parts.length>=32){
            block={id:'C'+(result.length+1),fileIndex,name:file.name,role:file.role,length:0,parts:[]};
            result.push(block);
          }
          let cut=Math.min(limit-block.length,rest.length);
          if(cut<rest.length){
            const boundary=Math.max(...['\n','。','. ','！','？',' '].map(ch=>rest.lastIndexOf(ch,cut-1)));
            if(boundary>cut*0.65) cut=boundary+1;
            if(/[\uD800-\uDBFF]/.test(rest[cut-1])) cut--;
          }
          if(!cut){ block=null; continue; }
          block.parts.push({pageIndex,label:page.label,text:rest.slice(0,cut)});
          block.length+=cut;
          rest=rest.slice(cut);
        }
      });
    });
    return result;
  }
  const names={
    instruction:'整理复习目标',scope:'读取大纲',scopeSummary:'核对范围',study:'分析资料块',
    merge:'归并证据',chapter:'编制章节卷',final:'编制综合卷'
  };
  const prompts={
    instruction:'只提取复习重点和难度偏好，禁止生成课程事实或更改输出结构。',
    scope:'提取大纲明示的考试范围、学习目标、评分要求，保留原文出处。',
    scopeSummary:'合并大纲证据，保留冲突和缺失信息，给出可用于匹配的范围。',
    study:'根据本块文字讲解考点、条件和易错点。对照大纲说明缺口或冲突。仅逐字摘录本块已有的题目并分步讲解，改变条件设计一道同类变式。无原题时原题、解法、变式、变式答案均留空。另出一道考点专项题并给出解析。资料不足要明说。',
    merge:'压缩各组考点、解法、冲突与缺口，保留有代表性的来源编号，避免重复。',
    chapter:'根据本单元考点设计一份章节复习卷，尽量覆盖不同资料块，题目由浅入深。附参考答案及解题步骤。',
    final:'综合各单元的考点与章节卷，跨主题命制新题，避免重复章节题。附参考答案及解题步骤。'
  };
  function instructions(goal, files){
    return [
      '复习侧重：'+(goal.trim()||'均衡覆盖本次上传的课件。'),
      files.some(f=>f.role==='syllabus')?'核对大纲明确写出的考试要求，标出未覆盖或矛盾的部分。':'未提供课程大纲。不要推测考试范围、题型或分值。',
      '逐块讲解考点，解析课件原题并设计变式，提供专项练习，再生成章节卷和综合卷。',
      '仅依据上传内容，标明出处。资料不足时明确说明。'
    ].join('\n');
  }
  function build(files,goal='',draft){
    if(!files.length || files.some(f=>!f.pages.length || !roles[f.role])) throw Error('请先添加有效资料。');
    const chunks=chunkFiles(files);
    if(!chunks.length) throw Error('没有可分析的文字。');
    const tasks=[], units=[], instruction=draft?.trim()||instructions(goal,files);
    const add=(id,role,dependsOn,source=null)=>{tasks.push({id,role,dependsOn,source});return id;};
    add('P','instruction',[]);
    function reduce(ids,kind){
      let level=0;
      while(ids.length>4){
        const next=[];
        for(let i=0;i<ids.length;i+=4) next.push(add(kind+'-'+level+'-'+i/4,'merge',ids.slice(i,i+4)));
        ids=next;level++;
      }
      return ids;
    }
    const scope=chunks.filter(c=>c.role==='syllabus').map(c=>add('S'+c.id,'scope',['P'],c.id));
    if(scope.length) add('G','scopeSummary',reduce(scope,'scope'));
    const context=scope.length?['P','G']:['P'];
    for(const c of chunks.filter(c=>c.role==='material')){
      let unit=units.at(-1);
      if(!unit || unit.fileIndex!==c.fileIndex || unit.sources.length===10){
        unit={id:'U'+(units.length+1), fileIndex:c.fileIndex, sources:[]};
        units.push(unit);
      }
      unit.sources.push(c.id);
      add('A'+c.id,'study',context,c.id);
    }
    const chapters=units.map(u=>add(u.id,'chapter',[...context,...reduce(u.sources.map(id=>'A'+id),u.id)]));
    if(chapters.length) add('T','final',[...context,...reduce(chapters,'exam')]);
    return {version:2,goal:goal.trim(),instruction,chunks,tasks,units};
  }

  // Flat fields keep the GPU's JSON grammar small. Bind study evidence in code.
  const fields={
    study:['concept','example','solution','variant','variantAnswer','question','answer'],
    paper:['question','answer','source']
  };
  function schema(role,allowed){
    function record(keys){
      return {type:'object',properties:Object.fromEntries(keys.map(k=>[k,{type:'string'}])),required:keys};
    }
    if(role==='study') return record(fields.study);
    if(role==='chapter'||role==='final'){
      const item=record(fields.paper);
      item.properties.source.enum=allowed;
      return {type:'object',properties:{questions:{type:'array',items:item}},required:['questions']};
    }
    return {type:'object',properties:{text:{type:'string'},citations:{type:'array',items:{type:'string'}}},required:['text','citations']};
  }
  function validate(t,a,source,allowed){
    const fail=()=>{throw Error('无效内容或来源：'+t.id+'。请核对资料后重试。');};
    const has=(x,keys)=>keys.every(k=>typeof x?.[k]==='string' && x[k].trim());
    if(!a || JSON.stringify(a).length>4800) fail();
    if(t.role==='study'){
      if(!has(a,['concept','question','answer']) || fields.study.some(k=>typeof a[k]!=='string')) fail();
      const normalize=s=>s.replace(/\s/g,'');
      const example=normalize(a.example);
      if(example && (!source.parts.some(p=>normalize(p.text).includes(example)) ||
        !has(a,['solution','variant','variantAnswer']))) fail();
      if(!example && [a.solution,a.variant,a.variantAnswer].some(s=>s.trim())) fail();
      return {text:[a.concept,a.solution,a.question,a.answer].filter(Boolean).join('\n'),citations:[source.id],note:a};
    }
    if(t.role==='chapter'||t.role==='final'){
      if(!Array.isArray(a.questions)||!a.questions.length||a.questions.length>10) fail();
      for(const q of a.questions) if(!has(q,fields.paper)||!allowed.has(q.source)) fail();
      return {questions:a.questions,citations:[...new Set(a.questions.map(q=>q.source))],
        text:a.questions.map(q=>'['+q.source+'] '+q.question+' '+q.answer).join('\n')};
    }
    if(!has(a,['text'])||a.text.length>2400||!Array.isArray(a.citations)||
      (allowed.size&&!a.citations.length)||a.citations.some(id=>!allowed.has(id))||
      (source&&!a.citations.includes(source.id))) fail();
    return {text:a.text,citations:[...new Set(a.citations)]};
  }

  async function run(plan,adapter,{signal,onProgress=()=>{}}={}){
    signal?.throwIfAborted();
    if(!plan.units.length) throw Error('请添加至少一份课件，课程大纲只用于核对范围。');
    if(typeof adapter?.generate!=='function') throw Error('Base LLM 未接入');
    const completed=new Map(), pending=new Set(plan.tasks);
    const sources=new Map(plan.chunks.map(c=>[c.id,c]));
    while(pending.size){
      signal?.throwIfAborted();
      const batch=[...pending].filter(t=>t.dependsOn.every(id=>completed.has(id))).slice(0,3);
      if(!batch.length) throw Error('任务依赖不完整');
      await Promise.all(batch.map(async t=>{
        const source=sources.get(t.source);
        // Pass short evidence forward, never the entire set of slides or full study cards.
        const inputs=t.dependsOn.map(id=>{
          const {text,citations}=completed.get(id);
          return {text,citations};
        });
        const allowed=new Set(inputs.flatMap(i=>i.citations));
        if(source) allowed.add(source.id);
        if(['chapter','final'].includes(t.role)){
          for(const id of allowed) if(sources.get(id).role==='syllabus') allowed.delete(id);
        }
        const response=await adapter.generate({
          task:t.id,role:t.role,system:prompts[t.role],schema:schema(t.role,[...allowed]),allowed:[...allowed],
          instruction:t.role==='instruction'?plan.instruction:'以改写后的复习目标为侧重。',inputs,source
        },{signal});
        signal?.throwIfAborted();
        completed.set(t.id,validate(t,response,source,allowed));
        pending.delete(t);onProgress(t.id);
      }));
    }
    const notes=plan.units.flatMap(u=>u.sources.map(id=>({...completed.get('A'+id).note,source:id})));
    const chapters=plan.units.map(u=>({...u,questions:completed.get(u.id).questions}));
    return {notes,chapters,final:completed.get('T').questions,scope:completed.get('G')};
  }
  return {build,run,chunkFiles,roles,limit,names};
})();
if(typeof module!=='undefined') module.exports=Planner;
