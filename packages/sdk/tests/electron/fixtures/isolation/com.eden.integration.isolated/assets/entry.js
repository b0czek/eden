import { value } from "./dependency.js";

const { instance } = await WebAssembly.instantiateStreaming(
  fetch(new URL("./answer.wasm", import.meta.url)),
);
window.loaded = { module: value, wasm: instance.exports.answer() };
