/* Shared routing and message builder. No lead details are persisted. */
const Brief = (() => {
  const platforms = ['Meta', 'Google', 'Amazon'];
  const services = {ads:'Performance Ads', qcom:'Quick Commerce', aivideo:'AI Videos', webdev:'Website & App Development'};
  const targets = {ads:'ads', qcom:'qcom-showcase', aivideo:'aivideo-showcase', webdev:'webdev-showcase'};
  const aliases = new Map([
    ['ads','ads'],['performanceads','ads'],['paidmedia','ads'],
    ['quickcommerce','qcom'],['qcom','qcom'],['aivideos','aivideo'],['aivideo','aivideo'],
    ['websiteappdevelopment','webdev'],['websiteandappdevelopment','webdev'],
    ['webappdevelopment','webdev'],['webdev','webdev'],['shopify','webdev']
  ]);
  const normalize = value => String(value || '').toLowerCase().replace(/[^a-z]/g,'');
  const channel = value => platforms.find(p => normalize(p) === normalize(value).replace(/ads$/,''));
  function parse(query) {
    const params = new URLSearchParams(query);
    const picked = new Set(), ads = new Set();
    const fields = params.getAll('service').flatMap(s => s.split(',')).map(normalize);
    const shopify = normalize(params.get('offer')) === 'shopify' || fields.includes('shopify');
    for (const key of fields) {
      if (aliases.has(key)) picked.add(aliases.get(key));
      if (channel(key)) { picked.add('ads'); ads.add(channel(key)); }
    }
    for (const raw of params.getAll('platform').flatMap(s => s.split(','))) {
      if (channel(raw)) { picked.add('ads'); ads.add(channel(raw)); }
    }
    if (shopify) picked.add('webdev');
    const ids = [...picked], channels = [...ads];
    const back = 'index.html' + (ids[0] === 'ads' && channels.length ? '?platform=' + channels[0] : '') +
      '#' + (targets[ids[0]] || (params.get('from') === 'footer' ? 'contact' : 'services'));
    return {ids, channels, shopify, back};
  }
  function link(platform) {
    const query = new URLSearchParams({service:services.ads});
    if (channel(platform)) query.set('platform',channel(platform));
    return 'inquiry.html?' + query;
  }
  function draft({ids=[], channels=[], name='', brand='', shopify=false}={}) {
    const selected = Object.keys(services).filter(id => ids.includes(id));
    const active = platforms.filter(p => channels.includes(p));
    const labels = selected.map(id => {
      if (id === 'ads') return services.ads + ' (' + (active.join(', ') || 'help me choose a platform') + ')';
      if (id === 'webdev' && shopify) return services.webdev + ' (Shopify)';
      return services[id];
    });
    const lines = ['Hi D2CPilot!', name.trim() && 'My name is ' + name.trim() + '.',
      brand.trim() && 'Brand or website: ' + brand.trim(),
      labels.length ? "I'm interested in:\n• " + labels.join('\n• ') : 'Could you help me choose a service for my brand?',
      'Can we discuss the next steps?'];
    return {count:selected.length, text:lines.filter(Boolean).join('\n')};
  }
  function whatsapp(text) {return 'https://wa.me/919992511325?text=' + encodeURIComponent(text);}
  return {platforms,services,parse,channel,link,draft,whatsapp};
})();
if (typeof module !== 'undefined') module.exports = Brief;

