// Small valid two-page PDF generated entirely from synthetic ASCII text.
export function examplePdf() {
  const streams = ['BT /F1 14 Tf 50 700 Td (Gravity: attraction between masses.) Tj ET',
    'BT /F1 14 Tf 50 700 Td (Inertia: resistance to changes in motion.) Tj ET'];
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>',
    ...streams.map(s => '<< /Length '+s.length+' >>\nstream\n'+s+'\nendstream'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((value,i) => { offsets.push(pdf.length); pdf += (i+1)+' 0 obj\n'+value+'\nendobj\n'; });
  const xref = pdf.length;
  pdf += 'xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+
    'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return pdf;
}
