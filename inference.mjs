// One in-browser model shared by all review agents. No remote inference.
import { CreateMLCEngine, prebuiltAppConfig } from "./llm.mjs";
import { generate, modelConfig, modelId, failureMessage, contextSize } from "./generation.mjs?v=36";

let engine;
self.onmessage = async ({ data: job }) => {
  try {
    if (!engine)
      engine = await CreateMLCEngine(modelId, {
        appConfig: modelConfig(prebuiltAppConfig),
        initProgressCallback: p => postMessage({progress:Math.round(p.progress * 100)})
      }, {context_window_size:contextSize});
    postMessage({answer:await generate(engine,job,retry => postMessage({retry}))});
  } catch (e) {
    postMessage({error:failureMessage(e, Boolean(engine))});
  }
};
