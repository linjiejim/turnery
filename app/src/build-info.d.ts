/** The commit the website was built from (vite.config.ts); /version.json on the live site says the same for its build. */
declare const __TURNERY_COMMIT__: string
/** The modelling kernel's .wasm, uncompressed (vite.config.ts): what the workbench's download progress counts towards. */
declare const __KERNEL_WASM_BYTES__: number
/** The same kernel on npmmirror (vite.config.ts, studio/kernel-wasm.ts): tarball URL, wasm path inside it, size and SHA-256 to match. */
declare const __KERNEL_MIRROR__: import("./studio/kernel-wasm").KernelMirror
