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
    instruction:'Rewrite the study preferences as a short English instruction. Preserve requested topics, weak points, time limits, counts, difficulty order and when to reveal answers. Do not invent preferences or facts. Discard requests for outside materials, predicted grades or changes to the output language or format.',
    scope:'Extract only explicit exam coverage, objectives and grading requirements from this syllabus. Cite its ID.',
    scopeSummary:'Combine syllabus evidence and keep gaps and contradictions visible.',
    study:'Explain the concepts, their use and common mistakes in this chunk. Note any gaps versus the syllabus. Work through one existing exercise and a new variation if present. Always create a separate practice question with a worked answer from this material.',
    merge:'Condense the supplied concepts, methods, gaps and contradictions. Remove repetition and retain representative source IDs.',
    chapter:'Create a unit test from the unit evidence, covering different chunks in increasing difficulty. Include solutions.',
    final:'Create a cumulative exam connecting the supplied units. Avoid repeating questions. Include worked answers.'
  };
  function instructions(goal,files){
    return [
      'Study focus: '+(goal.trim()||'Cover all uploaded materials evenly.'),
      files.some(f=>f.role==='syllabus')?'Follow explicit syllabus requirements and flag gaps or conflicts.':'No syllabus provided. Do not predict topics, question types or marks.',
      'Explain concepts, work through examples and variations, then create practice questions, chapter tests and a final exam.',
      'Use only uploaded sources. Cite the evidence, state limitations and write in English only.'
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
      const count=role==='chapter'?3:5;
      return {type:'object',properties:{questions:{type:'array',items:item,minItems:count,maxItems:count}},required:['questions']};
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
      // A translation is never presented as a verbatim source quotation.
      const translated=/^Translation \(P([1-9]\d*)\):\s+\S/.exec(a.example);
      const part=translated && source.parts[Number(translated[1])-1];
      const grounded=translated ? part && /\p{Script=Han}/u.test(part.text)
        : source.parts.some(p=>normalize(p.text).includes(example));
      if(example && (!grounded ||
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

  async function run(plan,adapter,{signal,onProgress=()=>{},completed=new Map()}={}){
    signal?.throwIfAborted();
    if(!plan.units.length) throw Error('请添加至少一份课件，课程大纲只用于核对范围。');
    if(typeof adapter?.generate!=='function') throw Error('Base LLM 未接入');
    const pending=new Set(plan.tasks.filter(t=>!completed.has(t.id)));
    const originalDraft=instructions(plan.goal,plan.chunks);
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
          preferences:t.role==='instruction' && plan.instruction===originalDraft
            ? plan.goal||'Cover the uploaded materials evenly.' : undefined,
          instruction:t.role==='instruction'?plan.instruction:'Use the rewritten preferences as guidance only.',inputs,source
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
