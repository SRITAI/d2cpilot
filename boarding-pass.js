/* D2C Airlines — Interactive Check-In Desk, Printer Sound & Animation, and Confirmed Lead Flow */
(() => {
  'use strict';

  const triggerBtn = document.getElementById('header-free-ticket');
  const modal = document.getElementById('d2c-boarding-modal');
  if (!triggerBtn || !modal) return;

  const dialog = modal.querySelector('.bp-dialog');
  const backdrop = modal.querySelector('.bp-backdrop');
  const closeBtn = document.getElementById('bp-close-btn');
  const soundBtn = document.getElementById('bp-sound-toggle');

  const viewCheckin = document.getElementById('bp-stage-checkin');
  const viewPrinting = document.getElementById('bp-stage-printing');
  const viewConfirmed = document.getElementById('bp-stage-confirmed');

  const form = document.getElementById('bp-checkin-form');
  const formError = document.getElementById('bp-form-error');
  const submitBtn = document.getElementById('bp-submit-btn');

  // Form inputs & live draft preview elements
  const inName = document.getElementById('bp-name');
  const inBrand = document.getElementById('bp-brand');
  const inLocation = document.getElementById('bp-location');
  const inPhone = document.getElementById('bp-phone');
  const inEmail = document.getElementById('bp-email');
  const inSpend = document.getElementById('bp-spend');
  const inConsent = document.getElementById('bp-consent');
  const inHp = document.getElementById('bp-hp-website');

  const draftPassenger = document.getElementById('bp-draft-passenger');
  const draftBrand = document.getElementById('bp-draft-brand');
  const draftSpend = document.getElementById('bp-draft-spend');
  const draftTurbulence = document.getElementById('bp-draft-turbulence');

  // Printer elements
  const printerStatus = document.getElementById('bp-printer-status');
  const emPassenger = document.getElementById('bp-em-passenger');
  const emBrand = document.getElementById('bp-em-brand');
  const emBookingId = document.getElementById('bp-em-booking');

  // Confirmed pass & action elements
  const successHeading = document.getElementById('bp-success-heading');
  const passPassenger = document.getElementById('bp-pass-passenger');
  const passBrand = document.getElementById('bp-pass-brand');
  const passBookingId = document.getElementById('bp-pass-booking');
  const passIssuedOn = document.getElementById('bp-pass-issued');
  const stubPassenger = document.getElementById('bp-stub-passenger');
  const stubBrand = document.getElementById('bp-stub-brand');
  const stubBookingId = document.getElementById('bp-stub-booking');
  const qrMount = document.getElementById('bp-qr-mount');
  const telemetryNote = document.getElementById('bp-telemetry-note');

  const btnDownloadPng = document.getElementById('bp-download-png');
  const btnDownloadPdf = document.getElementById('bp-download-pdf');
  const btnWhatsapp = document.getElementById('bp-whatsapp-cta');
  const btnHome = document.getElementById('bp-back-home');

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let openedAt = Date.now();
  let previousFocus = null;
  let muted = false;
  let audioCtx = null;
  let animTimers = [];
  let confirmedData = null;

  // ---------------------------------------------------------------------------
  // Optional Mechanical Printer + Wooden Stamp Sound Synthesizer (Web Audio API)
  // ---------------------------------------------------------------------------
  function getAudioCtx() {
    if (muted) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function playMechanicalPrintSound() {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const base = ctx.currentTime;
    // Crisp dot-matrix stepper ticks while ticket feeds out of slot
    for (let i = 0; i < 8; i++) {
      const t = base + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(720 + (i % 3) * 140, t);
      gain.gain.setValueAtTime(0.035, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.05);
    }
  }

  function playStampThumpSound() {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(165, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.14);
    gain.gain.setValueAtTime(0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  function syncSoundButton() {
    if (!soundBtn) return;
    soundBtn.setAttribute('aria-pressed', String(!muted));
    soundBtn.textContent = muted ? 'SOUND: OFF' : 'SOUND: ON';
  }

  if (soundBtn) {
    soundBtn.addEventListener('click', () => {
      muted = !muted;
      syncSoundButton();
    });
    syncSoundButton();
  }

  // ---------------------------------------------------------------------------
  // Modal State, Keyboard Focus Trap & Clean Stage Switching
  // ---------------------------------------------------------------------------
  function clearTimers() {
    while (animTimers.length) clearTimeout(animTimers.pop());
  }

  function setStage(stage) {
    viewCheckin.hidden = stage !== 'checkin';
    viewPrinting.hidden = stage !== 'printing';
    viewConfirmed.hidden = stage !== 'confirmed';
    if (stage === 'printing') {
      viewPrinting.classList.remove('is-printing', 'is-stamping', 'is-vibrating', 'is-stamped', 'is-lifting');
    }
    dialog.scrollTop = 0;
  }

  function openModal() {
    previousFocus = document.activeElement;
    openedAt = Date.now();
    modal.hidden = false;
    document.body.classList.add('bp-modal-open');
    if (confirmedData) {
      setStage('confirmed');
      btnDownloadPng.focus();
    } else {
      setStage('checkin');
      updateDraftPreview();
      requestAnimationFrame(() => inName.focus());
    }
  }

  function closeModal() {
    clearTimers();
    modal.hidden = true;
    document.body.classList.remove('bp-modal-open');
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    } else {
      triggerBtn.focus();
    }
  }

  function getFocusable() {
    return [...dialog.querySelectorAll(
      'a[href],button:not([disabled]),input:not([type="hidden"]):not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])'
    )].filter(el => !el.closest('[hidden]') && el.offsetParent !== null);
  }

  document.addEventListener('keydown', e => {
    if (modal.hidden) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key === 'Tab') {
      const list = getFocusable();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  triggerBtn.addEventListener('click', openModal);
  closeBtn.addEventListener('click', closeModal);
  backdrop.addEventListener('click', closeModal);
  btnHome.addEventListener('click', closeModal);

  // ---------------------------------------------------------------------------
  // Live Check-In Draft Preview & Client Validation
  // ---------------------------------------------------------------------------
  function getTurbulenceValues() {
    return [...form.querySelectorAll('input[name="turbulence"]:checked')].map(el => el.value);
  }

  function updateDraftPreview() {
    const pName = inName.value.trim();
    const bName = inBrand.value.trim();
    const spend = inSpend.value.trim();
    const tCount = getTurbulenceValues().length;
    draftPassenger.textContent = pName ? pName.toUpperCase() : 'AWAITING PASSENGER';
    draftBrand.textContent = bName ? bName.toUpperCase() : 'YOUR BRAND NAME';
    draftSpend.textContent = spend || 'Not specified';
    draftTurbulence.textContent = tCount ? `${tCount} tagged` : 'None tagged yet';
  }

  form.addEventListener('input', () => {
    updateDraftPreview();
    if (!formError.hidden) formError.hidden = true;
    for (const el of form.querySelectorAll('.is-invalid')) el.classList.remove('is-invalid');
  });

  function showFormError(msg, focusEl) {
    formError.textContent = msg;
    formError.hidden = false;
    if (focusEl) {
      const wrap = focusEl.closest('.bp-field');
      if (wrap) wrap.classList.add('is-invalid');
      focusEl.focus();
    }
  }

  function validateForm() {
    const passengerName = inName.value.trim();
    const brandName = inBrand.value.trim();
    const boardingLocation = inLocation.value.trim();
    const contactNumber = inPhone.value.trim();
    const email = inEmail.value.trim();
    const consent = inConsent.checked;

    if (passengerName.length < 2) {
      showFormError('Please enter your passenger full name (at least 2 characters).', inName);
      return null;
    }
    if (brandName.length < 2) {
      showFormError('Please enter the brand name we are flying today.', inBrand);
      return null;
    }
    if (boardingLocation.length < 3 || (!/^@?[a-zA-Z0-9._-]+(\.[a-zA-Z0-9._/-]+)?/.test(boardingLocation) && !/^https?:\/\//i.test(boardingLocation))) {
      showFormError('Please enter a valid website URL or Instagram @handle.', inLocation);
      return null;
    }
    const digits = contactNumber.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      showFormError('Please enter a valid 10–15 digit WhatsApp contact number.', inPhone);
      return null;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      showFormError('Please enter a valid email address for your flight updates.', inEmail);
      return null;
    }
    if (!consent) {
      showFormError('Please tick the consent checkbox so our crew can contact you regarding your audit.', inConsent);
      return null;
    }

    return {
      passengerName,
      brandName,
      boardingLocation,
      contactNumber,
      email,
      adSpend: inSpend.value.trim() || 'Not specified',
      turbulence: getTurbulenceValues(),
      consent: true,
      hpWebsite: inHp.value,
      openedAt,
      leadSource: 'd2c_airlines_header_free_ticket'
    };
  }

  // ---------------------------------------------------------------------------
  // Populate Verified Boarding Pass & Trigger < 3s Physical Printing Sequence
  // ---------------------------------------------------------------------------
  function populateConfirmedUi(ticket) {
    confirmedData = ticket;
    const firstName = ticket.firstName || String(ticket.passengerName || 'Friend').split(/\s+/)[0];

    successHeading.textContent = `WELCOME ABOARD, ${firstName.toUpperCase()}!`;

    passPassenger.textContent = ticket.passengerName.toUpperCase();
    passBrand.textContent = ticket.brandName.toUpperCase();
    passBookingId.textContent = ticket.bookingId;
    passIssuedOn.textContent = ticket.issuedOn;

    stubPassenger.textContent = ticket.passengerName.toUpperCase();
    stubBrand.textContent = ticket.brandName.toUpperCase();
    stubBookingId.textContent = ticket.bookingId;

    if (window.D2CBoardingExport) {
      qrMount.innerHTML = window.D2CBoardingExport.renderQrSvg(ticket.qrPayload);
    }

    // WhatsApp pre-filled connection to +91 99925 11325 with brand & booking reference
    const waMsg = `Hi D2CPilot! My brand ${ticket.brandName} just checked in at D2C Airlines for a FREE brand audit. Booking Ref: ${ticket.bookingId}. Ready for takeoff!`;
    btnWhatsapp.href = `https://wa.me/919992511325?text=${encodeURIComponent(waMsg)}`;

    // Honest integration status summary (never falsely claims external emails/CRM succeeded when creds are missing)
    const integ = ticket.integrations || {};
    const syncParts = [];
    syncParts.push(
      integ.database === 'supabase'
        ? 'Manifest saved in Supabase DB'
        : 'Manifest saved to local check-in database'
    );
    syncParts.push(integ.googleSheets === 'synced' ? 'Google Sheets: synced' : 'Google Sheets: setup pending credentials');
    syncParts.push(
      integ.customerEmail === 'sent' && integ.agencyEmail === 'sent'
        ? `Boarding pass emailed to ${ticket.email}`
        : 'Email dispatch: SMTP/Resend credentials pending setup'
    );
    telemetryNote.textContent = syncParts.join('  •  ');

    // Also populate printer emergence card preview
    emPassenger.textContent = ticket.passengerName.toUpperCase();
    emBrand.textContent = ticket.brandName.toUpperCase();
    emBookingId.textContent = ticket.bookingId;
  }

  function runPrinterSequence(ticket) {
    populateConfirmedUi(ticket);

    if (reducedMotion.matches) {
      setStage('confirmed');
      btnDownloadPng.focus();
      return;
    }

    clearTimers();
    setStage('printing');
    printerStatus.textContent = 'FEEDING CARDSTOCK FROM ATB PRINTER...';
    playMechanicalPrintSound();

    animTimers.push(setTimeout(() => {
      viewPrinting.classList.add('is-printing');
    }, 60));

    animTimers.push(setTimeout(() => {
      printerStatus.textContent = 'STAMPING BOARDING CLEARANCE...';
      viewPrinting.classList.add('is-stamping');
    }, 1180));

    animTimers.push(setTimeout(() => {
      playStampThumpSound();
      viewPrinting.classList.add('is-vibrating', 'is-stamped');
      printerStatus.textContent = 'BOARDING STATUS: CONFIRMED';
    }, 1440));

    animTimers.push(setTimeout(() => {
      viewPrinting.classList.add('is-lifting');
    }, 1860));

    // Strictly under 3 seconds total (2.45s)!
    animTimers.push(setTimeout(() => {
      setStage('confirmed');
      btnDownloadPng.focus();
    }, 2450));
  }

  // ---------------------------------------------------------------------------
  // Strict Server-Confirmed Submission (Never simulates lead capture)
  // ---------------------------------------------------------------------------
  form.addEventListener('submit', async e => {
    e.preventDefault();
    formError.hidden = true;

    const payload = validateForm();
    if (!payload) return;

    submitBtn.disabled = true;
    const origText = submitBtn.textContent;
    submitBtn.textContent = 'CHECKING IN WITH CREW...';

    try {
      const res = await fetch('/api/boarding-pass', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const body = await res.json().catch(() => null);
      if (!res.ok || !body || body.ok !== true || body.confirmed !== true || !body.bookingId) {
        const msg =
          (body && body.error) ||
          (res.status === 404 || res.status === 405 || res.status === 501
            ? 'Check-in backend is offline or missing credentials. Start the Node lead server (server.mjs) and configure Supabase / Email credentials before issuing tickets.'
            : 'Unable to store your check-in manifest right now. Please verify your details and try again.');
        showFormError(msg);
        return;
      }

      runPrinterSequence(body.ticket);
    } catch {
      showFormError('Network connection to the check-in server failed. Please ensure the backend endpoint /api/boarding-pass is running.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
    }
  });

  // ---------------------------------------------------------------------------
  // High-Res PNG & Binary PDF Download Actions
  // ---------------------------------------------------------------------------
  btnDownloadPng.addEventListener('click', async () => {
    if (!confirmedData || !window.D2CBoardingExport) return;
    btnDownloadPng.disabled = true;
    const prev = btnDownloadPng.textContent;
    btnDownloadPng.textContent = 'GENERATING PNG...';
    try {
      await window.D2CBoardingExport.downloadPng(confirmedData);
    } finally {
      btnDownloadPng.disabled = false;
      btnDownloadPng.textContent = prev;
    }
  });

  btnDownloadPdf.addEventListener('click', async () => {
    if (!confirmedData || !window.D2CBoardingExport) return;
    btnDownloadPdf.disabled = true;
    const prev = btnDownloadPdf.textContent;
    btnDownloadPdf.textContent = '...';
    try {
      await window.D2CBoardingExport.downloadPdf(confirmedData);
    } finally {
      btnDownloadPdf.disabled = false;
      btnDownloadPdf.textContent = prev;
    }
  });
})();
