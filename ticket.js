(() => {
  const $ = selector => document.querySelector(selector);
  const start = Brief.parse(location.search);
  const services = [...document.querySelectorAll('[name=service]')];
  const platforms = [...document.querySelectorAll('[name=platform]')];
  const selected = inputs => inputs.filter(input => input.checked).map(input => input.value);
  for (const input of services) input.checked = start.ids.includes(input.value);
  for (const input of platforms) input.checked = start.channels.includes(input.value);
  $('#return').href = start.back;
  function refresh() {
    const ids = selected(services);
    const showAds = ids.includes('ads');
    $('.subchoice').hidden = !showAds;
    const channels = showAds ? selected(platforms) : [];
    const message = Brief.draft({ids, channels, shopify:start.shopify, name:$('#name').value,brand:$('#brand').value});
    $('#count').textContent = message.count + ' selected';
    $('#text').textContent = message.text;
    $('#whatsapp').href = Brief.whatsapp(message.text);
    $('#ad-help').textContent = channels.length ? 'Choose as many platforms as you need.' : 'Leave these blank if you’d like our recommendation.';
  }
  $('#brief').addEventListener('input',refresh);
  addEventListener('pageshow',refresh);
  refresh();
  $('#copy').addEventListener('click',async () => {
    const result = $('#copied');
    try {
      await navigator.clipboard.writeText('+919992511325');
      result.textContent = 'Phone number copied.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents($('.direct a'));
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      result.textContent = 'Number selected. Use Copy on your device.';
    }
  });
})();
