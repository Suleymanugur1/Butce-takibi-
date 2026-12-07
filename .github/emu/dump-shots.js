// Ekran görüntülerini küçültüp (JPEG) iş günlüğüne base64 olarak yazar; günlükten geri açılabilir.
// node dump-shots.js <shots klasörü>   (sharp gerekir)
const fs = require('fs'), path = require('path'), sharp = require('sharp');
(async () => {
  const dir = process.argv[2];
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.png')).sort()) {
    try {
      const b = await sharp(path.join(dir, f)).resize({ width: 400 }).jpeg({ quality: 60 }).toBuffer();
      const s = b.toString('base64');
      console.log(`@@SHOT ${f.replace(/\.png$/, '.jpg')} ${s.length}`);
      for (let i = 0; i < s.length; i += 4000) console.log('@@B ' + s.slice(i, i + 4000));
      console.log('@@END');
    } catch (e) { console.log(`@@ERR ${f} ${e.message}`); }
  }
})();
