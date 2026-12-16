(() => {
  const root = document.getElementById('flight-crew');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = 'yes';
  const live = root.querySelector('.fc-sr');
  function flip(card, open) {
    const face = card.querySelector('.fc-front');
    const note = card.querySelector('.fc-back');
    const name = face.querySelector('strong').textContent;
    card.setAttribute('aria-expanded', String(open));
    face.setAttribute('aria-hidden', String(open));
    note.setAttribute('aria-hidden', String(!open));
    card.setAttribute('aria-label', name + ', ' + face.querySelector('.fc-job').textContent + (open ? '. Back to ID' : '. Flip crew ID'));
    if (open) card.setAttribute('aria-describedby', note.id);
    else card.removeAttribute('aria-describedby');
    live.textContent = open ? note.querySelector('strong').textContent + ' ' + note.querySelector('.fc-desc').textContent : name + ' — ' + face.querySelector('.fc-job').textContent;
  }
  root.addEventListener('click', e => {
    const card = e.target.closest('.fc-id');
    if (card) {
      const open = card.getAttribute('aria-expanded') !== 'true';
      flip(card, open);
      window.D2CFlightAudio?.cardFlip(open);
    }
  });
  root.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const card = e.target.closest('.fc-id[aria-expanded="true"]');
    if (card) flip(card, false);
  });
})();
