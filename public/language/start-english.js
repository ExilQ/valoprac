// 13.10: links marked data-start-english open the trainer in English. The app
// reads the same stored preference as the in-app language selector; without
// JavaScript the link still opens the trainer, where the selector is available.
const key = 'valoprac-locale-v1';
for (const link of document.querySelectorAll('a[data-start-english]')) {
  link.addEventListener('click', () => {
    try { localStorage.setItem(key, 'en'); } catch { /* The trainer still opens; the selector stays available. */ }
  });
}
