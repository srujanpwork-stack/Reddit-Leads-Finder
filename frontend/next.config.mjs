/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "export", // Generates static HTML/JS/CSS export in out/ for 100% efficient hosting
  trailingSlash: true,
  images: {
    unoptimized: true
  }
};

export default nextConfig;
