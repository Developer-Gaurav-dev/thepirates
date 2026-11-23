/** Explicit actions stay ordered; a slow network keeps only the latest automatic position. */
export function createWatchingQueue() {
  let active = false, automatic = null, paused = false, disposed = false;
  const manual = [], idle = [];
  const drain = () => {
    if (active) return;
    const next = manual.shift() || (!paused && automatic);
    if (!next) { idle.splice(0).forEach(resolve => resolve()); return; }
    if (next === automatic) automatic = null;
    active = true;
    Promise.resolve().then(next.task).then(next.resolve, next.reject).finally(() => { active = false; drain(); });
  };
  const item = (task, enqueue) => new Promise((resolve, reject) => {
    if (disposed) { resolve(null); return; }
    enqueue({ task, resolve, reject }); drain();
  });
  return {
    manual(task) { return item(task, next => manual.push(next)); },
    automatic(task) {
      if (paused) return Promise.resolve(null);
      return item(task, next => { automatic?.resolve(null); automatic = next; });
    },
    pauseAutomatic() { paused = true; automatic?.resolve(null); automatic = null; drain(); },
    resumeAutomatic() { paused = false; drain(); },
    flush() { return active || manual.length || automatic ? new Promise(resolve => idle.push(resolve)) : Promise.resolve(); },
    dispose() { disposed = true; automatic?.resolve(null); automatic = null; manual.splice(0).forEach(next => next.resolve(null)); drain(); }
  };
}
