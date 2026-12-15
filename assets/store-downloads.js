(() => {
  const links = document.querySelectorAll('[data-store-download]');
  if (!links.length) return;

  let refreshing = false;

  async function refreshDownloads() {
    if (refreshing || document.hidden) return;
    refreshing = true;
    try {
      const response = await fetch('/api/store-downloads', { signal: AbortSignal.timeout(10500) });
      if (!response.ok) return;
      const availability = await response.json();
      for (const link of links) {
        const available = availability[link.dataset.storeDownload];
        if (typeof available !== 'boolean') continue;
        if (available) {
          link.href = link.dataset.storeUrl;
        } else {
          link.removeAttribute('href');
        }
        link.querySelector('[data-download-status]').textContent = available ? 'Download' : 'Coming soon';
      }
    } catch {
      // Keep the last confirmed state when the availability service can't be reached.
    } finally {
      refreshing = false;
    }
  }

  void refreshDownloads();
  window.setInterval(refreshDownloads, 60000);
  document.addEventListener('visibilitychange', refreshDownloads);
})();
