import { WebWorkerMLCEngineHandler } from "@mlc-ai/web-llm";
import { installWebGPUAdapterShim } from "../services/webgpuAdapterShim";

installWebGPUAdapterShim();

const handler = new WebWorkerMLCEngineHandler();

self.onmessage = (msg: MessageEvent) => {
  handler.onmessage(msg);
};
