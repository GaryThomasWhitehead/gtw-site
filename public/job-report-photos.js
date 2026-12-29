(() => {
  let heicDecoder;
  function loadHeicDecoder() {
    if (typeof window.heic2any === 'function') return Promise.resolve(window.heic2any);
    if (!heicDecoder) heicDecoder = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js';
      script.onload = () => typeof window.heic2any === 'function' ? resolve(window.heic2any) : reject(new Error('Photo converter unavailable'));
      script.onerror = () => reject(new Error('Photo converter unavailable'));
      document.head.appendChild(script);
    }).catch(error => { heicDecoder = undefined; throw error; });
    return heicDecoder;
  }
  const isPhoto = file => file.type.startsWith('image/') || /\.(jpe?g|jfif|png|webp|gif|bmp|avif|heic|heif|tiff?|ico|svg)$/i.test(file.name);
  async function convert(file, size = 800, quality = 0.58, square = true) {
    function draw(blob) {
      const url = URL.createObjectURL(blob);
      return new Promise((resolve, reject) => {
        const image = new Image();
        image.onerror = () => reject(new Error('Cannot open photo'));
        image.onload = () => {
          try {
            const edge = Math.min(image.naturalWidth, image.naturalHeight);
            if (!edge) throw new Error('Empty image');
            const canvas = document.createElement('canvas');
            const width = square ? edge : image.naturalWidth, height = square ? edge : image.naturalHeight;
            const scale = Math.min(1, size / Math.max(width, height));
            canvas.width = Math.max(1, Math.round(width * scale));
            canvas.height = Math.max(1, Math.round(height * scale));
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, (image.naturalWidth-width)/2, (image.naturalHeight-height)/2, width, height, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', quality));
          } catch (error) { reject(error); }
        };
        image.src = url;
      }).finally(() => URL.revokeObjectURL(url));
    }
    try { return await draw(file); } catch {}
    try {
      const header = new Uint8Array(await file.slice(0, 64).arrayBuffer());
      const signature = String.fromCharCode(...header);
      if (/\.(heic|heif)$/i.test(file.name) || /image\/hei[cf]/i.test(file.type) ||
        (signature.slice(4,8) === 'ftyp' && /heic|heix|hevc|hevx|heim|heis|mif1|msf1/.test(signature.slice(8)))) {
        const decoder = await loadHeicDecoder();
        const jpeg = await decoder({blob:file,toType:'image/jpeg',quality:0.75});
        return await draw(Array.isArray(jpeg) ? jpeg[0] : jpeg);
      }
    } catch {}
    throw new Error('Could not read ' + file.name + '. Open it in Photos and share or save a JPEG copy, then try again.');
  }
  async function asAttachment(file) {
    if (!isPhoto(file)) return file;
    const blob = await (await fetch(await convert(file, 1600, 0.78, false))).blob();
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', {type:'image/jpeg'});
  }
  window.frontlineReportPhotos = { convert, isPhoto, asAttachment };
})();
