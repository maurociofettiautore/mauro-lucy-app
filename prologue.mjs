export function extractPrologue(source) {
  const text=source.replace(/\r\n?/g,'\n').trim();
  const boundary=text.search(/^CAPITOLO[ \t]+(?:1|I)[ \t]*$/im);
  const preview=text.slice(0,boundary).trim();
  if(boundary<1 || boundary>80000 || !/^PROLOGO[ \t]*\n/i.test(preview) ||
     /^[ \t]*(?:CAPITOLO|PARTE|EPILOGO|INTERLUDIO)\b/im.test(preview))
    throw Error('Limiti del prologo incerti. Carica un file con il solo prologo.');
  return preview;
}
