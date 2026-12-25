// A small valid PDF with N pages for browser tests: Letter pages with a ruled grid, a thick frame and a line of text on each.
export function miniPdf(n = 3) {
  const objs = []; const add = (s) => { objs.push(s); return objs.length; };
  const cat = add(""), pages = add(""), font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const kids = [];
  for (let i = 1; i <= n; i++) {
    let c = "0.85 g 36 36 540 720 re f 1 g 40 40 532 712 re f 0 g 3 w 40 40 532 712 re S 0.6 G 1 w\n";
    for (let y = 100; y < 740; y += 40) c += `50 ${y} m 560 ${y} l S\n`;
    c += `0.1 0.2 0.6 rg 60 700 120 30 re f BT /F1 28 Tf 70 760 Td (Page ${i} of ${n}) Tj ET\n`;
    const cs = add(`<< /Length ${c.length} >>\nstream\n${c}endstream`);
    kids.push(add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${cs} 0 R >>`));
  }
  objs[cat - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`;
  objs[pages - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${n} >>`;
  let out = "%PDF-1.4\n"; const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xr = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xr}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}
