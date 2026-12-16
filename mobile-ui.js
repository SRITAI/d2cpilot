(() => {
  const phone = window.matchMedia('(max-width: 720px)');

  // Reuse the print copy and keep the original link and animation inside the artwork.
  const services = Array.from(document.querySelectorAll('.svc-interactive-card'), card => {
    const copy = card.querySelector('.qcom-bag-copy');
    return { card, copy, actions: copy.nextElementSibling };
  });
  function fitCaptions() {
    for (const { card, copy, actions } of services) {
      if (phone.matches) card.append(copy);
      else actions.before(copy);
    }
  }
  if (services.length) {
    fitCaptions();
    phone.addEventListener('change', fitCaptions);
  }

  // Start with a phone-sized storefront and keep subsequent choices under user control.
  if (phone.matches && document.querySelector('.portfolio')) {
    document.querySelector('.switch button:last-child')?.click();
  }
})();
