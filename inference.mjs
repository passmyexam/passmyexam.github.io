// One in-browser model shared by all review agents. No remote inference.
import { CreateMLCEngine, prebuiltAppConfig } from "./llm.mjs";
import { generate, modelConfig, modelId } from "./generation.mjs?v=35";

let engine;
self.onmessage = async ({ data: job }) => {
  try {
    if (!engine)
      engine = await CreateMLCEngine(modelId, {
        appConfig: modelConfig(prebuiltAppConfig),
        initProgressCallback: p => postMessage({progress:Math.round(p.progress * 100)})
      }, {context_window_size:8192});
    postMessage({answer:await generate(engine,job)});
  } catch (e) {
    postMessage({
      error: !engine
        ? "模型加载失败。请检查网络、WebGPU 和可用显存。"
        : /context|length|window/i.test(e.message)
          ? "超出模型上下文，请缩短指令或分批上传。"
          : e.message === "non-English model output"
            ? "模型重试后仍包含非英文内容，请简化复习要求后重试。"
            : "模型未返回完整结果，请减少资料或重试。"
    });
  }
};
