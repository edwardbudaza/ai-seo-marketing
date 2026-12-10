// Prerendered at build, cached in R2, regenerated at most every 60s.
export const revalidate = 60;

export default function CacheCheck() {
  return (
    <main className="p-8 font-mono">
      Rendered at {new Date().toISOString()}
    </main>
  );
}
