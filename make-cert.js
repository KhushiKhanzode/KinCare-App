// Makes a self-signed certificate so KinCare can run over https on your Wi-Fi.
// Phones only allow the microphone (voice assistant) on https:// or localhost.   Run once:  node make-cert.js
// Needs "openssl" (Mac/Linux have it; on Windows it comes with Git for Windows). Then restart:  node server.js
const { execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const ip = process.env.HOST_IP || (() => { for (const l of Object.values(os.networkInterfaces())) for (const i of l) if ((i.family === 'IPv4' || i.family === 4) && !i.internal && !i.address.startsWith('192.168.56.')) return i.address; return '127.0.0.1'; })();
const dir = path.join(__dirname, 'certs'); fs.mkdirSync(dir, { recursive: true });
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '825', '-keyout', path.join(dir, 'key.pem'), '-out', path.join(dir, 'cert.pem'),
  '-subj', '/CN=kincare', '-addext', `subjectAltName=IP:${ip},IP:127.0.0.1,DNS:localhost`], { stdio: 'inherit' });
console.log(`\nDone. Restart the server and open https://${ip}:3000 on the phone.\nThe phone shows a one-time warning (the certificate is self-made): choose Advanced > Continue.`);
