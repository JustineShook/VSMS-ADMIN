import { useEffect, useState } from 'react';
import { DEFAULT_BRAND_COLOR, subscribeBrandColor } from '../services/branding';

export function Brand() {
  const [color, setColor] = useState(DEFAULT_BRAND_COLOR);
  useEffect(() => subscribeBrandColor(setColor, () => setColor(DEFAULT_BRAND_COLOR)), []);
  return <a href="/" className="inline-flex items-center gap-0 text-inherit no-underline" aria-label="VeResc home"><span aria-hidden="true" className="h-11 w-11 shrink-0" style={{ backgroundColor: color, maskImage: 'url(/veresc-silver-v.png)', WebkitMaskImage: 'url(/veresc-silver-v.png)', maskSize: 'contain', WebkitMaskSize: 'contain', maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat', maskPosition: 'center', filter: 'drop-shadow(0 0 2px rgba(255,255,255,.9))' }} /><span className="text-2xl font-bold leading-tight tracking-tight text-white">Ve<span className="text-[#91D5FF]">Resc</span></span></a>;
}
