// Run manually in DevTools on the OLD app's exact origin. Reads only these two legacy keys.
(() => {
  const storage = {};
  for (const key of ['guild-seed-v4-members', 'guild-seed-v4-extra-flowers']) storage[key] = localStorage.getItem(key);
  const snapshot = { schemaVersion: 1, kind: 'legacyStorageSnapshot', exportedAt: new Date().toISOString(), storage };
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url;
  link.download = `legacy-export-${Date.now()}.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  // No setItem/removeItem/clear, no Firebase/token keys, no network or automatic upload.
})();
