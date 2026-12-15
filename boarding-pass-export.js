/* D2C Airlines — Verified Pure-JS QR Generator, High-Res Boarding Pass Canvas & Binary PDF Export */
(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // 1. Compact ISO-18004 QR Encoder (Byte Mode, Version 4, Level M -> up to 62 bytes)
  //    Encodes strictly anonymous booking reference — zero PII ever in QR/barcode.
  // ---------------------------------------------------------------------------
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();

  const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const root = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const buf = new Uint8Array(data.length + ecLen);
    buf.set(data);
    for (let i = 0; i < data.length; i++) {
      const factor = buf[i];
      if (factor !== 0) {
        for (let j = 0; j < gen.length; j++) {
          buf[i + j] ^= gfMul(gen[j], factor);
        }
      }
    }
    return buf.slice(data.length);
  }

  // BCH format strings for EC Level M (indicator 00) & masks 0..7 after 0x5412 XOR mask
  const FORMAT_M = [
    0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0
  ];

  function createQrMatrix(text) {
    const bytes = new TextEncoder().encode(String(text || '').slice(0, 62));
    const V = 4;
    const size = 17 + 4 * V; // 33x33

    // Build 64-byte data bitstream (Version 4-M capacity = 2 blocks x 32 data + 18 EC = 100 total)
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);
    const totalDataBits = 64 * 8;
    pushBits(0, Math.min(4, totalDataBits - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);
    const pads = [0xec, 0x11];
    for (let pi = 0; bits.length < totalDataBits; pi++) pushBits(pads[pi & 1], 8);

    const rawData = new Uint8Array(64);
    for (let i = 0; i < 64; i++) {
      let val = 0;
      for (let b = 0; b < 8; b++) val = (val << 1) | bits[i * 8 + b];
      rawData[i] = val;
    }

    const blk1 = rawData.slice(0, 32);
    const blk2 = rawData.slice(32, 64);
    const ec1 = rsEncode(blk1, 18);
    const ec2 = rsEncode(blk2, 18);
    const codewords = [];
    for (let i = 0; i < 32; i++) {
      codewords.push(blk1[i], blk2[i]);
    }
    for (let i = 0; i < 18; i++) {
      codewords.push(ec1[i], ec2[i]);
    }

    // Initialize fixed function patterns
    const grid = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const fixed = Array.from({ length: size }, () => new Uint8Array(size));

    const setFixed = (r, c, v) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      grid[r][c] = v;
      fixed[r][c] = 1;
    };

    const placeFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || c < 0 || r >= size || c >= size) continue;
          const dark =
            dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
              (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFixed(r, c, dark ? 1 : 0);
        }
      }
    };
    placeFinder(0, 0);
    placeFinder(0, size - 7);
    placeFinder(size - 7, 0);

    // Alignment pattern for V=4 centered at (26, 26)
    for (let dr = -2; dr <= 2; dr++) {
      for (let dc = -2; dc <= 2; dc++) {
        const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
        setFixed(26 + dr, 26 + dc, dark ? 1 : 0);
      }
    }

    // Timing lines
    for (let i = 8; i < size - 8; i++) {
      const bit = i % 2 === 0 ? 1 : 0;
      if (!fixed[6][i]) setFixed(6, i, bit);
      if (!fixed[i][6]) setFixed(i, 6, bit);
    }

    // Dark module & reserve format cells
    setFixed(4 * V + 9, 8, 1);
    for (let i = 0; i < 9; i++) {
      if (!fixed[8][i]) setFixed(8, i, 0);
      if (!fixed[i][8]) setFixed(i, 8, 0);
    }
    for (let i = 0; i < 8; i++) {
      if (!fixed[8][size - 1 - i]) setFixed(8, size - 1 - i, 0);
      if (i < 7 && !fixed[size - 1 - i][8]) setFixed(size - 1 - i, 8, 0);
    }

    // Zigzag data placement (100 bytes = 800 bits; 7 remainder bits fill 807 cells)
    const cwBits = [];
    for (const cw of codewords) {
      for (let b = 7; b >= 0; b--) cwBits.push((cw >>> b) & 1);
    }
    while (cwBits.length < 807) cwBits.push(0);

    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const r = upward ? size - 1 - step : step;
        for (let dc = 0; dc < 2; dc++) {
          const c = col - dc;
          if (!fixed[r][c]) {
            grid[r][c] = cwBits[bitIdx++] || 0;
          }
        }
      }
      upward = !upward;
    }

    const maskFn = [
      (r, c) => (r + c) % 2 === 0,
      (r, c) => r % 2 === 0,
      (r, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
      (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
      (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
    ];

    function applyFormat(mGrid, maskId) {
      const fmt = FORMAT_M[maskId];
      // Bits b = 14 (MSB) down to 0 (LSB): top-left wraparound + split edge copies
      for (let i = 0; i <= 5; i++) {
        mGrid[8][i] = (fmt >>> (14 - i)) & 1;
        mGrid[i][8] = (fmt >>> i) & 1;
      }
      mGrid[8][7] = (fmt >>> 8) & 1;
      mGrid[8][8] = (fmt >>> 7) & 1;
      mGrid[7][8] = (fmt >>> 6) & 1;

      for (let i = 0; i < 7; i++) {
        mGrid[size - 1 - i][8] = (fmt >>> (14 - i)) & 1;
      }
      for (let i = 0; i < 8; i++) {
        mGrid[8][size - 8 + i] = (fmt >>> (7 - i)) & 1;
      }
    }

    function penalty(g) {
      let score = 0;
      for (let r = 0; r < size; r++) {
        let run = 1;
        for (let c = 1; c < size; c++) {
          if (g[r][c] === g[r][c - 1]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (let c = 0; c < size; c++) {
        let run = 1;
        for (let r = 1; r < size; r++) {
          if (g[r][c] === g[r - 1][c]) {
            run++;
            if (run === 5) score += 3;
            else if (run > 5) score += 1;
          } else run = 1;
        }
      }
      for (let r = 0; r < size - 1; r++) {
        for (let c = 0; c < size - 1; c++) {
          const s = g[r][c] + g[r][c + 1] + g[r + 1][c] + g[r + 1][c + 1];
          if (s === 0 || s === 4) score += 3;
        }
      }
      return score;
    }

    let bestScore = Infinity;
    let bestGrid = null;
    for (let m = 0; m < 8; m++) {
      const cand = grid.map((row, r) => {
        const out = new Int8Array(row);
        for (let c = 0; c < size; c++) {
          if (!fixed[r][c] && maskFn[m](r, c)) out[c] ^= 1;
        }
        return out;
      });
      applyFormat(cand, m);
      const sc = penalty(cand);
      if (sc < bestScore) {
        bestScore = sc;
        bestGrid = cand;
      }
    }

    return bestGrid;
  }

  function renderQrSvg(text, className = 'bp-qr-svg') {
    const mat = createQrMatrix(text);
    const n = mat.length;
    const quiet = 2;
    const dim = n + quiet * 2;
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mat[r][c]) d += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
    return `<svg class="${className}" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="Anonymous booking verification QR code"><rect width="${dim}" height="${dim}" fill="#fffdf6"/><path d="${d}" fill="#181613"/></svg>`;
  }

  function drawQrToCanvas(ctx, text, x, y, size) {
    const mat = createQrMatrix(text);
    const n = mat.length;
    const quiet = 2;
    const cell = size / (n + quiet * 2);
    ctx.fillStyle = '#fffdf6';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#181613';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mat[r][c]) {
          ctx.fillRect(
            x + (c + quiet) * cell,
            y + (r + quiet) * cell,
            Math.ceil(cell),
            Math.ceil(cell)
          );
        }
      }
    }
  }

  function drawBarcodeToCanvas(ctx, seedStr, x, y, w, h) {
    let hash = 2166136261;
    for (let i = 0; i < seedStr.length; i++) {
      hash ^= seedStr.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    let px = x;
    const endX = x + w;
    ctx.fillStyle = '#181613';
    while (px < endX) {
      hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
      const bw = 3 + (hash % 4) * 3;
      const gw = 3 + ((hash >>> 8) % 3) * 3;
      if (px + bw > endX) break;
      ctx.fillRect(px, y, bw, h);
      px += bw + gw;
    }
  }

  // ---------------------------------------------------------------------------
  // 2. High-Resolution 2800x1120 Canvas Ticket Renderer (matches bp-ticket-paper.webp)
  // ---------------------------------------------------------------------------
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function fitText(ctx, text, maxW, startPx, family, weight = '400') {
    let px = startPx;
    while (px > 18) {
      ctx.font = `${weight} ${px}px ${family}`;
      if (ctx.measureText(text).width <= maxW) break;
      px -= 2;
    }
    return px;
  }

  async function renderTicketCanvas(data) {
    const W = 2800, H = 1120;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready.catch(() => {});
    }

    const [paperImg, stampFrameImg] = await Promise.all([
      loadImage('assets/bp-ticket-paper.webp'),
      loadImage('assets/bp-confirmed-frame.webp')
    ]);

    // Warm cream matte backdrop behind ticket margin (so transparent notches read cleanly in PDF/PNG)
    ctx.fillStyle = '#faf5e7';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(paperImg, 0, 0, W, H);

    const INK = '#181613';
    const MUTED = '#544b3f';
    const RED = '#b2261c';
    const DISPLAY = 'Anton, Impact, "Arial Narrow", sans-serif';
    const BODY = '"DM Sans", Arial, sans-serif';
    const MONO = '"Cascadia Mono", Consolas, "Courier New", monospace';

    // Top Gold Header Band (`y = 28..190`) — Crimson plane left of title (matches CSS 1:1)
    ctx.save();
    ctx.translate(124, 108);
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.moveTo(26, -18);
    ctx.lineTo(-22, 0);
    ctx.lineTo(-4, 7);
    ctx.lineTo(18, -11);
    ctx.lineTo(3, 9);
    ctx.lineTo(15, 22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = INK;
    ctx.font = `400 74px ${DISPLAY}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('D2C AIRLINES', 168, 110);

    ctx.fillStyle = INK;
    ctx.font = `700 28px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText('OFFICIAL BRAND BOARDING PASS', 1960, 112);

    ctx.font = `400 50px ${DISPLAY}`;
    ctx.fillText('D2C AIRLINES', 2690, 96);
    ctx.font = `700 22px ${MONO}`;
    ctx.fillText('STUB / GATE COPY', 2690, 146);
    ctx.textAlign = 'left';

    // Left Body Fields (`x = 102..1960`)
    const pName = String(data.passengerName || '').toUpperCase();
    const bName = String(data.brandName || '').toUpperCase();

    // Row 1: Passenger & Brand
    ctx.fillStyle = MUTED;
    ctx.font = `700 24px ${MONO}`;
    ctx.fillText('PASSENGER', 102, 266);
    ctx.fillText('BRAND', 1040, 266);

    ctx.fillStyle = INK;
    fitText(ctx, pName, 890, 62, DISPLAY);
    ctx.fillText(pName, 102, 326);

    fitText(ctx, bName, 890, 62, DISPLAY);
    ctx.fillText(bName, 1040, 326);

    // Subtle divider
    ctx.strokeStyle = 'rgba(24,22,19,0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(102, 392);
    ctx.lineTo(1956, 392);
    ctx.stroke();

    // Row 2: Route (`FROM: LOW ROAS  -->  TO: SMARTER GROWTH`)
    ctx.fillStyle = MUTED;
    ctx.font = `700 24px ${MONO}`;
    ctx.fillText('FROM', 102, 438);
    ctx.fillText('TO', 1120, 438);

    ctx.fillStyle = INK;
    ctx.font = `400 76px ${DISPLAY}`;
    ctx.fillText('LOW ROAS', 102, 514);
    ctx.fillStyle = RED;
    ctx.fillText('SMARTER GROWTH', 1120, 514);

    // Dashed flight path + crimson plane between FROM & TO
    ctx.save();
    ctx.strokeStyle = RED;
    ctx.lineWidth = 5;
    ctx.setLineDash([16, 12]);
    ctx.beginPath();
    ctx.moveTo(585, 512);
    ctx.lineTo(955, 512);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.translate(1015, 512);
    ctx.fillStyle = RED;
    ctx.beginPath();
    ctx.moveTo(40, -18);
    ctx.lineTo(-22, -2);
    ctx.lineTo(-2, 7);
    ctx.lineTo(25, -12);
    ctx.lineTo(7, 10);
    ctx.lineTo(20, 25);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(24,22,19,0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(102, 585);
    ctx.lineTo(1956, 585);
    ctx.stroke();

    // Row 3: Specs Bar (`FLIGHT`, `CLASS`, `SEAT`, `GATE`, `FARE`)
    const specs = [
      ['FLIGHT', 'D2C-001', 102],
      ['CLASS', 'BUSINESS GROWTH', 385],
      ['SEAT', '01A', 920],
      ['GATE', 'ROI', 1150],
      ['FARE', '₹0.00', 1390]
    ];
    for (const [k, v, sx] of specs) {
      ctx.fillStyle = MUTED;
      ctx.font = `700 23px ${MONO}`;
      ctx.fillText(k, sx, 632);
      ctx.fillStyle = INK;
      ctx.font = `400 50px ${DISPLAY}`;
      ctx.fillText(v, sx, 688);
    }

    // Row 4: Status, Booking ID, Issued Date + Clear Red CONFIRMED Stamp on Right Seal Zone
    ctx.fillStyle = MUTED;
    ctx.font = `700 23px ${MONO}`;
    ctx.fillText('BOARDING STATUS', 102, 785);
    ctx.fillText('BOOKING ID', 560, 785);
    ctx.fillText('ISSUED ON', 1085, 785);

    ctx.fillStyle = RED;
    ctx.font = `400 54px ${DISPLAY}`;
    ctx.fillText('CONFIRMED', 102, 845);

    ctx.fillStyle = INK;
    ctx.font = `700 38px ${MONO}`;
    ctx.fillText(data.bookingId || '', 560, 844);
    ctx.font = `700 33px ${MONO}`;
    ctx.fillText(data.issuedOn || '', 1085, 844);

    // Tilted Red Rubber Stamp (`CONFIRMED`) cleanly in right seal area (zero text overlap)
    ctx.save();
    ctx.translate(1715, 825);
    ctx.rotate(-0.11);
    ctx.globalAlpha = 0.88;
    ctx.drawImage(stampFrameImg, -205, -70, 410, 140);
    ctx.fillStyle = RED;
    ctx.font = `400 66px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText('CONFIRMED', 0, -2);
    ctx.font = `700 18px ${MONO}`;
    ctx.fillText('D2C AIRLINES · CLEARED', 0, 42);
    ctx.restore();

    // Footer band inside main ticket (`y = 1005..1090`)
    ctx.fillStyle = INK;
    ctx.font = `800 31px ${BODY}`;
    ctx.fillText('“Your brand is officially cleared for a reality check.”', 102, 1044);

    ctx.fillStyle = MUTED;
    ctx.font = `700 22px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText('Complimentary digital brand audit. Not valid for actual air travel.', 1960, 1044);
    ctx.textAlign = 'left';

    // Right Detachable Stub (`x = 2050..2705`)
    ctx.fillStyle = MUTED;
    ctx.font = `700 21px ${MONO}`;
    ctx.fillText('PASSENGER', 2068, 250);
    ctx.fillStyle = INK;
    fitText(ctx, pName, 600, 40, DISPLAY);
    ctx.fillText(pName, 2068, 294);

    ctx.fillStyle = MUTED;
    ctx.font = `700 21px ${MONO}`;
    ctx.fillText('BRAND', 2068, 350);
    ctx.fillStyle = INK;
    fitText(ctx, bName, 600, 40, DISPLAY);
    ctx.fillText(bName, 2068, 394);

    ctx.fillStyle = MUTED;
    ctx.font = `700 21px ${MONO}`;
    ctx.fillText('FLIGHT', 2068, 456);
    ctx.fillText('SEAT / GATE', 2380, 456);
    ctx.fillStyle = INK;
    ctx.font = `400 44px ${DISPLAY}`;
    ctx.fillText('D2C-001', 2068, 502);
    ctx.fillText('01A · ROI', 2380, 502);

    ctx.fillStyle = MUTED;
    ctx.font = `700 21px ${MONO}`;
    ctx.fillText('BOOKING ID', 2068, 566);
    ctx.fillStyle = INK;
    ctx.font = `700 32px ${MONO}`;
    ctx.fillText(data.bookingId || '', 2068, 608);

    // QR Code containing ONLY opaque booking ref (`D2C-PASS:<bookingId>|REF:<verifyRef>`)
    drawQrToCanvas(ctx, data.qrPayload || ('D2C-PASS:' + (data.bookingId || '')), 2068, 650, 290);
    drawBarcodeToCanvas(ctx, data.verifyRef || data.bookingId || 'D2C-001', 2390, 668, 290, 170);

    ctx.fillStyle = MUTED;
    ctx.font = `700 19px ${MONO}`;
    ctx.fillText('REF ONLY · ZERO PII', 2390, 868);
    ctx.fillText('POWERED BY D2CPILOT', 2068, 1044);

    return canvas;
  }

  // ---------------------------------------------------------------------------
  // 3. Valid Pure-JS Binary PDF 1.4 Packager (Zero external CDN libraries!)
  // ---------------------------------------------------------------------------
  function buildPdfFromCanvas(canvas) {
    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.94);
    const b64 = jpegDataUrl.split(',')[1];
    const binStr = atob(b64);
    const imgBytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) imgBytes[i] = binStr.charCodeAt(i);

    // Page points: 842pt wide x 336.8pt tall (exact 2.5 aspect ratio landscape boarding ticket)
    const ptW = 842.0;
    const ptH = +(ptW * (canvas.height / canvas.width)).toFixed(2);
    const contentStream = `q\n${ptW} 0 0 ${ptH} 0 0 cm\n/Im0 Do\nQ\n`;
    const enc = new TextEncoder();

    const chunks = [];
    const offsets = [0];
    let byteLen = 0;
    const pushBytes = u8 => {
      chunks.push(u8);
      byteLen += u8.length;
    };
    const pushStr = s => pushBytes(enc.encode(s));

    pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

    offsets.push(byteLen);
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    offsets.push(byteLen);
    pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

    offsets.push(byteLen);
    pushStr(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${ptW} ${ptH}] /Resources << /XObject << /Im0 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`
    );

    offsets.push(byteLen);
    pushStr(`4 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

    offsets.push(byteLen);
    pushStr(
      `5 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${imgBytes.length} >>\nstream\n`
    );
    pushBytes(imgBytes);
    pushStr('\nendstream\nendobj\n');

    const xrefPos = byteLen;
    pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
    for (let i = 1; i < offsets.length; i++) {
      pushStr(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
    }
    pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);

    const total = new Uint8Array(byteLen);
    let pos = 0;
    for (const c of chunks) {
      total.set(c, pos);
      pos += c.length;
    }
    return new Blob([total], { type: 'application/pdf' });
  }

  async function downloadPng(data) {
    const canvas = await renderTicketCanvas(data);
    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
    const safeId = String(data.bookingId || 'D2C-001').replace(/[^A-Za-z0-9-_]/g, '');
    triggerSave(blob, `D2C-Airlines-Boarding-Pass-${safeId}.png`);
  }

  async function downloadPdf(data) {
    const canvas = await renderTicketCanvas(data);
    const blob = buildPdfFromCanvas(canvas);
    const safeId = String(data.bookingId || 'D2C-001').replace(/[^A-Za-z0-9-_]/g, '');
    triggerSave(blob, `D2C-Airlines-Boarding-Pass-${safeId}.pdf`);
  }

  function triggerSave(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  window.D2CBoardingExport = {
    createQrMatrix,
    renderQrSvg,
    renderTicketCanvas,
    buildPdfFromCanvas,
    downloadPng,
    downloadPdf
  };
})();
