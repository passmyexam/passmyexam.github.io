// One in-browser model shared by all review agents. No remote inference.
import { CreateMLCEngine, prebuiltAppConfig } from "./llm.mjs";
import { generate, modelConfig, modelId, failureMessage, contextSize } from "./generation.mjs?v=40";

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
    const parts = job.source?.parts;
    const location = parts?.length ? " · " + job.source.name + " · " +
      [...new Set([parts[0].label,parts.at(-1).label])].join(" 至 ") : "";
    postMessage({error:failureMessage(e, Boolean(engine)) + location});
  }
};
