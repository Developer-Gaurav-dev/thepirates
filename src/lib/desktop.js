const tauri = () => (typeof window !== 'undefined' ? window.__TAURI__ : undefined);

export const isDesktopApp = () => Boolean(tauri()?.core?.invoke);

export async function getDesktopInfo() {
  const api = tauri();
  if (!api?.core?.invoke) return null;
  return api.core.invoke('desktop_info');
}

export async function minimizeDesktopWindow() {
  const api = tauri();
  if (!api?.core?.invoke) return false;
  await api.core.invoke('minimize_window');
  return true;
}

export async function toggleDesktopMaximize() {
  const api = tauri();
  if (!api?.core?.invoke) return null;
  return api.core.invoke('toggle_maximize');
}

export async function closeDesktopWindow() {
  const api = tauri();
  if (!api?.core?.invoke) return false;
  await api.core.invoke('close_window');
  return true;
}
