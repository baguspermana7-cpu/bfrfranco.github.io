/* numeral-rules.mjs — what a traceability probe must NOT count as a quantity (PRD-CONV-CDU-MINI-TRACE D4).
   An identifier names a thing; it is not a reading. A text is an identifier when every token that carries a digit is
   an identifier token (words without digits may stand around it: "bal BV-01", "M-01 manifold", "P-01A (duty)").
   Identifier tokens:
     tags        R1  FT-01  ΔT-01  TT-01Σ  HV-03  P-01A  PDIC-02  CH-M-101
     bubble no.  01  (the number line of an ISA bubble, under "FT")
     codes       L2L  L2A  (letter-digit-letter)
     references  §01  F11.3  (a document section or clause)
     redundancy  N+1  2N  (a configuration designation, not a reading)
     speed       0.5×  4×  (a multiplier control label)
   Self-contained so browser probes can serialise it (fn.toString()): no closure over module scope. */
export function isIdentifierText(s) {
  var toks = String(s).trim().split(/[\s·–—(),/]+/).filter(Boolean), digit = 0;
  for (var i = 0; i < toks.length; i++) {
    var k = toks[i]; if (!/\d/.test(k)) continue; digit++;
    if (/^[A-ZΔ]{1,5}(?:-[A-Z])?-?\d{1,3}[A-Z]?Σ?$/.test(k)) continue;
    if (/^0\d{1,2}$/.test(k)) continue;
    if (/^[A-Z]\d[A-Z]$/.test(k)) continue;
    if (/^§\d+(?:\.\d+)*$/.test(k) || /^[A-Z]\d{1,2}(?:\.\d+)+$/.test(k)) continue;
    if (/^N\+\d$/.test(k) || /^\d?N$/.test(k)) continue;
    if (/^\d+(?:\.\d+)?×$/.test(k)) continue;
    return false;
  }
  return digit > 0;
}
