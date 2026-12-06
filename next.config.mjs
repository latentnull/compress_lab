/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack(config, { isServer, webpack }) {
    if (!isServer) {
      // Some codecs (Ghostscript's Emscripten loader, glTF-Transform's NodeIO) reference Node built-ins
      // on code paths that never run in the browser. Strip the "node:" scheme and stub the modules out.
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource) => {
          resource.request = resource.request.replace(/^node:/, "");
        }),
      );
      config.resolve.fallback = {
        ...config.resolve.fallback,
        fs: false, path: false, module: false, crypto: false, url: false, worker_threads: false,
      };
    }
    return config;
  },
};

export default nextConfig;
