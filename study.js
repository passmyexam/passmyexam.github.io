(() => {
  const run = $("#run"),
    state = $("#state"),
    output = $("#answer"),
    meter = $("#meter");
  let active = null, checkpoint = null;
  const names = Planner.names;
  function clear() {
    active?.abort();
    checkpoint = null;
    output.replaceChildren();
    meter.hidden = true;
    state.textContent = "尚未运行";
    run.textContent = "启动本地分析";
  }
  document.addEventListener("click", (e) => {
    if (
      e.target.closest(
        '[data-act="back"],[data-act="restore"],[data-act="confirm"]',
      )
    )
      clear();
  });
  $("#instruction").addEventListener("input", clear);
  if (!navigator.gpu) {
    $("#device").textContent = "仅计划模式";
    $("#requirements").textContent =
      "当前浏览器没有 WebGPU。请用支持 WebGPU 的桌面浏览器打开 HTTPS 页面，或导出任务包。";
    run.disabled = true;
  }
  function render(a) {
    const sections = ['Concepts','Examples','Practice','Chapter tests','Final exam'];
    const nav = document.createElement('nav');
    nav.setAttribute('aria-label','复习内容');
    const content = document.createElement('div');
    content.className = 'results';
    content.lang = 'en';
    const footer = document.createElement('div');
    footer.className = 'row resultFooter';
    footer.innerHTML = '<small>点击来源核对原文。模型可能出错。</small><button class="link">下载全部结果</button>';
    footer.querySelector('button').onclick = () => {
      const sources = plan.chunks.map(c=>c.id+' · '+c.name+' · '+span(c));
      const data = new Blob([JSON.stringify({sources,...a},null,2)],{type:'application/json'});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(data);
      link.download = 'AI4Examination-review.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),15000);
    };
    function cite(id) {
      const index=plan.chunks.findIndex(c=>c.id===id), c=plan.chunks[index];
      return button('chunk:'+index,id+' · '+esc(c.name)+' · '+span(c),'tag');
    }
    function solution(text) {
      return '<details><summary>Show answer and explanation</summary><p>'+esc(text)+'</p></details>';
    }
    function card(title,source,html) {
      return '<article><div class="row"><h3>'+esc(title)+'</h3>'+cite(source)+'</div>'+html+'</article>';
    }
    function paper(title,questions) {
      return '<h3 class="paperTitle">'+esc(title)+'</h3>'+questions.map((q,i)=>
        card('Question '+(i+1),q.source,'<p>'+esc(q.question)+'</p>'+solution(q.answer))).join('');
    }
    function display(tab) {
      [...nav.children].forEach((b,i)=>b.setAttribute('aria-pressed',i===tab));
      if(tab===4) {
        content.innerHTML=paper('Final exam',a.final);
      } else if(tab===3) {
        content.innerHTML=a.chapters.map((u,i)=>paper('Unit '+(i+1)+' · '+files[u.fileIndex].name+' · '+u.sources[0]+' – '+u.sources.at(-1),u.questions)).join('');
      } else {
        const scope=tab===0 && a.scope ? '<article><h3>Syllabus coverage</h3><p>'+esc(a.scope.text)+'</p>'+a.scope.citations.map(cite).join(' ')+'</article>':'';
        content.innerHTML=scope+a.notes.map((n,i)=>{
          let html='<p>'+esc(n.concept)+'</p>';
          if(tab===1) html=n.example.trim()?
            '<b>'+(n.example.startsWith('Translation (P')?'Translated exercise · check the source':'Source exercise')+'</b><p>'+esc(n.example)+'</p><b>Worked solution</b><p>'+esc(n.solution)+'</p>'+
            '<b>Generated variation</b><p>'+esc(n.variant)+'</p>'+solution(n.variantAnswer):
            n.exerciseOmitted ? '<p>The exercise or solution could not be verified. Open the source to review this section.</p>' :
            '<p>No exercise was identified in this section. Try the practice questions.</p>';
          if(tab===2) html='<p>'+esc(n.question)+'</p>'+solution(n.answer);
          return card(sections[tab]+' '+(i+1),n.source,html);
        }).join('');
      }
    }
    sections.forEach((name,i)=>{
      const b=document.createElement('button');
      b.textContent=name;
      b.onclick=()=>display(i);
      nav.append(b);
    });
    const archive=document.createElement('button');
    archive.className='link';
    archive.textContent='云端存档';
    archive.onclick=()=>Vault.save();
    footer.append(archive);
    output.replaceChildren(nav,content,footer);
    display(0);
  }
  run.onclick = async () => {
    if (active) {
      active.abort();
      return;
    }
    if (!plan?.instruction.trim()) {
      say("请先填写指令。");
      $("#instruction").closest("details").open = true;
      $("#instruction").focus();
      return;
    }
    // Only validated tasks from this exact plan can be reused, in this tab.
    const completed = checkpoint?.plan === plan && checkpoint.instruction === plan.instruction
      ? checkpoint.completed : new Map();
    clear();
    checkpoint = {plan, instruction:plan.instruction, completed};
    const controller = (active = new AbortController()),
      { signal } = controller;
    run.textContent = "停止分析";
    $("#instruction").readOnly = true;
    action("restore").disabled = true;
    const p = plan;
    meter.hidden = false;
    meter.max = p.tasks.length;
    meter.value = completed.size;
    let worker,
      queue = Promise.resolve();
    const request = (r) =>
      new Promise((resolve, reject) => {
        signal.throwIfAborted();
        const cancel = () => reject(signal.reason);
        signal.addEventListener("abort", cancel, { once: true });
        const label =
          names[r.role] + " " + r.task + " · " + (meter.value + 1) + " / " + meter.max;
        state.textContent = label;
        worker.onerror = () =>
          reject(Error("模型组件启动失败，请检查网络和浏览器支持。"));
        worker.onmessage = ({ data }) => {
          if (data.retry) {
            state.textContent = label + " · " + data.retry;
            return;
          }
          if ("progress" in data) {
            state.textContent =
              data.progress >= 100
                ? label
                : "准备模型 · " + data.progress + "%";
            return;
          }
          signal.removeEventListener("abort", cancel);
          if (data.error) return reject(Error(label + " · " + data.error));
          resolve(data.answer);
        };
        worker.postMessage(r);
      });
    try {
      worker = new Worker("./inference.mjs?v=40", { type: "module" });
      signal.addEventListener("abort", () => worker.terminate(), {
        once: true,
      });
      // Planner may submit three jobs at once. A single GPU engine runs them serially.
      const answer = await Planner.run(
        p,
        { generate: (r) => (queue = queue.then(() => request(r))) },
        { signal, completed, onProgress: () => meter.value = completed.size },
      );
      signal.throwIfAborted();
      render(answer);
      checkpoint = null;
      state.textContent = "已完成 · " + meter.max + " 个任务";
      run.textContent = "重新分析";
    } catch (e) {
      if (signal.aborted) {
        if (!$("#review").hidden) state.textContent = "已停止";
      } else state.textContent = e.message;
      if (checkpoint && completed.size && completed.size < p.tasks.length) {
        state.textContent += " 本页保留了 " + completed.size + " 个已完成任务，请勿刷新。";
        run.textContent = "继续分析";
      } else run.textContent = "重新分析";
    } finally {
      worker?.terminate();
      active = null;
      $("#instruction").readOnly = false;
      action("restore").disabled = false;
    }
  };
})();
