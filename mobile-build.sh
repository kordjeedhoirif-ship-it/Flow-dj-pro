#!/bin/bash
set -eu
mkdir -p web/mobile
target="$PWD/web/mobile"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
npm pack demucs@1.0.0 --silent --ignore-scripts
echo "83aadd00d48cd2a0c2e81e2a35616f4fa41a41f5c07efcc4a5c1959377b4ec42  demucs-1.0.0.tgz" | sha256sum -c -
tar xf demucs-1.0.0.tgz package/dist package/LICENSE.md
cp package/dist/{apply,dsp,wav-utils,onnx-htdemucs}.js package/LICENSE.md "$target/"
npm pack onnxruntime-web@1.22.0 --silent --ignore-scripts
tar xf onnxruntime-web-1.22.0.tgz package/dist/ort.wasm.bundle.min.mjs package/dist/ort-wasm-simd-threaded.{wasm,mjs}
cp package/dist/{ort.wasm.bundle.min.mjs,ort-wasm-simd-threaded.wasm,ort-wasm-simd-threaded.mjs} "$target/"
sed -i "s|'onnxruntime-node'|'./ort.wasm.bundle.min.mjs'|; /ort.env.wasm.wasmPaths/d; s/\['webgpu', 'wasm'\]/['wasm'], enableCpuMemArena:false, enableMemPattern:false/" "$target/onnx-htdemucs.js"
