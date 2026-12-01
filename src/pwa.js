export async function registerPwa(canUpdate, notify) {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    let requested = false;
    let button;
    const offer = () => {
      if (button || !registration.waiting || !navigator.serviceWorker.controller) return;
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary update-action';
      button.textContent = 'Обновить приложение';
      button.addEventListener('click', () => {
        if (!canUpdate()) {
          notify('Завершите редактирование, затем обновите приложение.');
          return;
        }
        requested = true;
        button.disabled = true;
        registration.waiting?.postMessage({ type: 'ACTIVATE_VERSION' });
      });
      document.body.append(button);
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (requested && canUpdate()) location.reload();
      else if (requested) {
        button.disabled = false;
        button.addEventListener('click', () => { if (canUpdate()) location.reload(); }, { once: true });
      }
    });
    registration.addEventListener('updatefound', () => {
      registration.installing?.addEventListener('statechange', event => {
        if (event.target.state === 'installed') offer();
      });
    });
    offer();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && navigator.onLine) registration.update().catch(() => {});
    });
  } catch {
    // The regular browser app remains available if service workers are disabled.
  }
}
