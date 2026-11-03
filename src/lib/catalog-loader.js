// Limit upstream/API pressure and publish each shelf without waiting for the slowest source.
export async function loadCatalogPages(jobs, onPage, signal) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, async () => {
    while (!signal.aborted && next < jobs.length) {
      const job = jobs[next++];
      try {
        const page = await job();
        if (!signal.aborted) onPage(page);
      } catch { /* Other sources and existing cached titles remain usable. */ }
    }
  }));
}
