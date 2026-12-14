// Put into each Godot game's index.html by build.py, before Godot's own script.
// Files over Cloudflare Pages' 25 MiB limit are stored gzipped and cut into parts
// (index.wasm.gz.0, .1, …). Godot fetches the whole file; this rejoins and unzips it.
(() => {
  const SPLIT = __SPLIT__; // file name -> number of parts
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    const name = url.pathname.split("/").pop();
    const parts = SPLIT[name];
    if (!parts) return realFetch(input, init);
    let i = 0, reader = null;
    const joined = new ReadableStream({
      async pull(out) {
        for (;;) {
          if (!reader) {
            if (i === parts) return out.close();
            const r = await realFetch(new URL(`${name}.gz.${i++}`, url));
            if (!r.ok) throw new Error(`${name}: part ${i - 1} failed (${r.status})`);
            reader = r.body.getReader();
          }
          const { done, value } = await reader.read();
          if (!done) return out.enqueue(value);
          reader = null;
        }
      },
    });
    const type = name.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
    return Promise.resolve(new Response(joined.pipeThrough(new DecompressionStream("gzip")), { headers: { "Content-Type": type } }));
  };
})();
