const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const excludedArtworkIds = new Set(require('../app/art/excluded-artworks.json'));

const repo = path.resolve(__dirname, '..');
const sourceDirectory = process.argv[2];
const heroSource = process.argv[3];
const auditFile = process.argv[4];
const watermark = '\u00a9 Gary Thomas Whitehead';
const corrections = {
  'Blue Mountians': 'Blue Mountains',
  'Lifes path through the trees': "Life's Path Through the Trees",
  'Overcast blue skys': 'Overcast Blue Skies',
  '20220406_074627': 'Untitled Study',
};

function titleFor(stem) {
  return corrections[stem] || stem.split(' ').map((word, index) => {
    const lower = word.toLowerCase();
    return index > 0 && ['a', 'and', 'at', 'for', 'in', 'of', 'the', 'through', 'vs'].includes(lower) ? lower : word[0].toUpperCase() + word.slice(1);
  }).join(' ');
}

function watermarkSvg(width, height) {
  const font = Math.max(12, Math.min(24, Math.round(Math.min(width, height) * .05)));
  const tileWidth = Math.round(font * 15.5);
  const tileHeight = Math.max(80, font * 6);
  const labelFont = Math.max(10, Math.min(17, Math.round(width / 65)));
  const labelWidth = labelFont * 14.5;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs><pattern id="credit" width="${tileWidth}" height="${tileHeight}" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)">
      <text x="8" y="${font + 6}" font-family="Arial, sans-serif" font-size="${font}" font-weight="600" fill="white" fill-opacity=".26" stroke="#111" stroke-opacity=".3" stroke-width=".7" paint-order="stroke">${watermark}</text>
    </pattern></defs>
    <rect width="100%" height="100%" fill="url(#credit)"/>
    <rect x="${Math.max(0, width - labelWidth - 16)}" y="${height - labelFont - 15}" width="${labelWidth + 16}" height="${labelFont + 15}" fill="#111" fill-opacity=".52"/>
    <text x="${width - 8}" y="${height - 8}" text-anchor="end" font-family="Arial, sans-serif" font-size="${labelFont}" fill="white" fill-opacity=".95">${watermark}</text>
  </svg>`);
}

async function createPreview(input, output) {
  const original = await fs.readFile(input);
  const resized = await sharp(original).rotate().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
  const { width, height } = resized.info;
  await sharp(resized.data).composite([{ input: watermarkSvg(width, height) }]).webp({ quality: 78 }).toFile(output);
  return { width, height, sourceHash: crypto.createHash('sha256').update(original).digest('hex'), previewHash: crypto.createHash('sha256').update(await fs.readFile(output)).digest('hex') };
}

(async () => {
  if (!sourceDirectory || !heroSource || !auditFile) throw new Error('Usage: node scripts/build-art-previews.cjs <art-folder> <private-hero-original> <private-audit.json>');
  const output = path.join(repo, 'public/art-previews');
  await fs.mkdir(output, { recursive: true });
  const files = (await fs.readdir(sourceDirectory)).filter(name => /\.(png|jpe?g)$/i.test(name)).sort((a, b) => {
    const nameOrder = path.parse(a).name.localeCompare(path.parse(b).name);
    return nameOrder || (path.extname(a).toLowerCase() === '.png' ? -1 : 1);
  });
  const usedIds = new Set();
  const artworks = [];
  const audit = [];
  for (const filename of files) {
    const stem = path.parse(filename).name;
    const title = titleFor(stem);
    const baseId = (stem === 'Blue Mountians' ? 'Blue Mountains' : stem).toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    let id = baseId;
    let version = 1;
    while (usedIds.has(id)) id = `${baseId}-${++version}`;
    usedIds.add(id);
    if (excludedArtworkIds.has(id)) continue;
    const src = `/art-previews/${id}.webp`;
    const info = await createPreview(path.join(sourceDirectory, filename), path.join(repo, 'public', src));
    artworks.push({ id, title: version === 1 ? title : `${title} (${version})`, src, width: info.width, height: info.height });
    audit.push({ id, filename, ...info });
  }
  const hero = await createPreview(heroSource, path.join(output, 'homepage-landscape.webp'));
  await fs.writeFile(path.join(repo, 'app/art/artworks.json'), JSON.stringify(artworks, null, 2) + '\n');
  await fs.writeFile(auditFile, JSON.stringify({ watermark, maxDimension: 1280, artworkCount: artworks.length, artworks: audit, hero }, null, 2) + '\n');
  console.log(JSON.stringify({ artworks: artworks.length, files: artworks.length + 1, watermark, previewDirectory: output }));
})().catch(error => { console.error(error); process.exitCode = 1; });
