const fs = require('fs');
const path = require('path');

const hamburgerCSS = `
/* Mobile Hamburger Styles */
.hamburger-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: var(--surface2);
  border: 1px solid var(--border);
  color: var(--text);
  cursor: pointer;
  flex: none;
}
.desktop-btn { display: inline-flex; }
.mobile-btn { display: none; }
.mobile-menu-drawer {
  display: none;
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  box-shadow: 0 20px 40px rgba(0,0,0,0.6);
  padding: 18px 20px 24px;
  flex-direction: column;
  gap: 14px;
  z-index: 999;
}
.mobile-menu-drawer.open { display: flex; }
.mobile-menu-links {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.mobile-nav-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 16px;
  border-radius: 12px;
  font-size: 16px;
  font-weight: 600;
  color: var(--text2);
  background: var(--surface2);
  border: 1px solid transparent;
  text-decoration: none;
}
.mobile-nav-item:hover, .mobile-nav-item.on {
  color: var(--text);
  background: var(--surface3);
  border-color: var(--border);
}
.mobile-menu-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid var(--divider);
}
@media (max-width: 890px) {
  .nav .c .links { display: none !important; }
  .desktop-btn { display: none !important; }
  .mobile-btn { display: inline-flex !important; }
  .hamburger-btn { display: flex !important; }
  .nav .c { flex-wrap: nowrap !important; min-height: 64px; }
}
`;

const hamburgerScript = `
<script>
(function() {
  var btn = document.querySelector('.hamburger-btn');
  var drawer = document.querySelector('.mobile-menu-drawer');
  if (btn && drawer) {
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      drawer.classList.toggle('open');
      var isOpen = drawer.classList.contains('open');
      btn.innerHTML = isOpen ? 
        '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>' :
        '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="17" x2="20" y2="17"></line></svg>';
    });
    document.addEventListener('click', function(e) {
      if (!drawer.contains(e.target) && !btn.contains(e.target)) {
        drawer.classList.remove('open');
        btn.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="17" x2="20" y2="17"></line></svg>';
      }
    });
  }
})();
</script>
`;

function processFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  let html = fs.readFileSync(filePath, 'utf8');
  if (html.includes('hamburger-btn')) return; // already processed

  // Add CSS into <style>
  if (html.includes('</style>')) {
    html = html.replace('</style>', hamburgerCSS + '\n</style>');
  }

  // Update header to include hamburger button and drawer
  const headerMatch = html.match(/(<header class="nav">[\s\S]*?<\/header>)/i);
  if (headerMatch) {
    let header = headerMatch[1];
    
    // add desktop-btn class to existing buttons in header
    header = header.replace(/class="bt sm"/g, 'class="bt sm desktop-btn"');
    header = header.replace(/class="bf sm"/g, 'class="bf sm desktop-btn"');

    // add mobile-btn and hamburger button before </div></div></header>
    const buttonGroupMatch = header.match(/(<div style="display:flex;gap:12px;align-items:center">)([\s\S]*?)(<\/div><\/div><\/header>)/i);
    if (buttonGroupMatch) {
      const newHeader = header.replace(
        buttonGroupMatch[0],
        `${buttonGroupMatch[1]}${buttonGroupMatch[2]}<a class="bf sm mobile-btn" href="/" style="padding:0 14px;height:38px;font-size:13px">Start investing</a><button type="button" class="hamburger-btn" aria-label="Toggle menu"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" y1="7" x2="20" y2="7"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="17" x2="20" y2="17"></line></svg></button></div></div>
        <div class="mobile-menu-drawer">
          <nav class="mobile-menu-links">
            <a href="/" class="mobile-nav-item"><span>Investors</span><span style="color:var(--muted)">›</span></a>
            <a href="businesses.html" class="mobile-nav-item"><span>Businesses</span><span style="color:var(--muted)">›</span></a>
            <a href="institutions.html" class="mobile-nav-item"><span>Institutions</span><span style="color:var(--muted)">›</span></a>
            <a href="about.html" class="mobile-nav-item"><span>About us</span><span style="color:var(--muted)">›</span></a>
            <a href="contact.html" class="mobile-nav-item"><span>Contact</span><span style="color:var(--muted)">›</span></a>
          </nav>
          <div class="mobile-menu-actions">
            <a href="/" class="bt" style="height:48px">Log in</a>
            <a href="/" class="bf" style="height:48px">Start investing</a>
          </div>
        </div>
      </header>`
      );
      html = html.replace(headerMatch[0], newHeader);
    }
  }

  // Add script before </body>
  if (html.includes('</body>')) {
    html = html.replace('</body>', hamburgerScript + '\n</body>');
  }

  fs.writeFileSync(filePath, html, 'utf8');
  console.log('Added hamburger menu to:', filePath);
}

const baseDir = path.resolve(__dirname, '..');
const files = [
  'public/about.html',
  'public/businesses.html',
  'public/contact.html',
  'public/institutions.html',
  'public/investors.html',
  'public/privacy.html',
  'public/risk-disclosure.html',
  'public/terms.html',
  'public/landing/about.html',
  'public/landing/businesses.html',
  'public/landing/contact.html',
  'public/landing/index.html',
  'public/landing/institutions.html',
  'public/landing/investors.html',
  'public/landing/privacy.html',
  'public/landing/risk-disclosure.html',
  'public/landing/terms.html'
];

files.forEach(f => {
  const p = path.join(baseDir, f);
  processFile(p);
});
