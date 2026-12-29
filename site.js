(() => {
  const theme = document.getElementById('theme');
  theme.onclick = () => {
    const dark = document.documentElement.dataset.theme !== 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    theme.setAttribute('aria-label', 'Switch to ' + (dark ? 'light' : 'dark') + ' mode');
    theme.querySelector('use').setAttribute('href', dark ? '#sun' : '#moon');
  };

  if (location.protocol === 'file:') {
    for (const link of document.links) {
      if (link.protocol === 'file:' && link.pathname.endsWith('/')) link.pathname += 'index.html';
    }
  }
})();
