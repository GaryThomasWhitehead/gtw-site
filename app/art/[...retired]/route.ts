export function GET() {
  return new Response("The original artwork file is no longer publicly served. Visit /art for watermarked previews.", {
    status: 410,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
