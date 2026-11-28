declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
};

const vscodeApi = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;
vscodeApi?.postMessage({ type: 'ready' });
