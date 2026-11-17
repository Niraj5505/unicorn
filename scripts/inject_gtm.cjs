const fs = require('fs');
const path = require('path');

const gtmTag = `
<!-- Google Tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-MD9NHKN5"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
</script>
<!-- End Google Tag -->
`;

function processFile(filePath) {
  if (!fs.existsSync(filePath)) {
    console.log('File not found:', filePath);
    return;
  }
  let content = fs.readFileSync(filePath, 'utf8');
  if (content.includes('GTM-MD9NHKN5')) {
    console.log('Already has GTM:', filePath);
    return;
  }
  if (content.includes('<head>')) {
    content = content.replace('<head>', '<head>' + gtmTag);
  } else if (/<head[^>]*>/i.test(content)) {
    content = content.replace(/(<head[^>]*>)/i, '$1' + gtmTag);
  } else if (content.includes('</head>')) {
    content = content.replace('</head>', gtmTag + '</head>');
  } else {
    content = gtmTag + content;
  }
  fs.writeFileSync(filePath, content, 'utf8');
  console.log('Added GTM to:', filePath);
}

const baseDir = path.resolve(__dirname, '..');
const files = [
  'index.html',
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
