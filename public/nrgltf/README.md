# nrglTF WebAssembly module

`nrgltf.mjs` and `nrgltf.wasm` are a build of [nrglTF](https://github.com/NOT-REAL-GAMES/nrglTF),
the engine-agnostic runtime for KHR_interactivity and the NRG extensions. The authoring tool loads
them at run time for its nrglTF engine view (see `src/nrg/nrgltfPlayer.ts`).

Built from nrglTF commit `d5044b14d4f0ce7557824f2985e2c38fa80fa15ccf237ea4d27d15cc5ac95cd4` with Emscripten 7.0.5.

To update, build nrglTF for WebAssembly and copy the two files here:

```sh
emcmake cmake -S . -B build-wasm -DCMAKE_BUILD_TYPE=Release
cmake --build build-wasm --target nrgltf_wasm
cp build-wasm/nrgltf.mjs build-wasm/nrgltf.wasm <authoring tool>/public/nrgltf/
```

nrglTF is licensed under Apache-2.0, as is this tool.
