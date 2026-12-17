const copy = {
  es: {
    title:'Vistas de Compartir', plan:'Plan de ejemplo', className:'El Manicero · 18 dic',
    menu:'Menú Compartir', share:'Compartir plan', copy:'Copiar enlace', nativeShort:'Menú del teléfono',
    native:'Más opciones para compartir', cta:'Ver en Taste Cali', story:'Historia de Instagram',
    menuNote:'La última opción aparece en dispositivos compatibles.',
    whatsappNote:'Simulación de la tarjeta. WhatsApp decide cómo muestra el enlace y la imagen.',
    copyNote:'Copia la URL de la ficha en el idioma elegido, lista para pegar en otra app.',
    nativeNote:'El teléfono recibe la pregunta y el enlace, y muestra las apps disponibles en ese dispositivo.',
    instagramNote:'Maqueta de una historia. Usa Copiar enlace para llevar la URL al sticker Enlace.',
    seeMessage:'Ver el mensaje que prepara el botón', copied:'Enlace copiado', url:'Enlace del plan',
  },
  en: {
    title:'Sharing previews', plan:'Sample plan', className:'El Manicero · 18 Dec',
    menu:'Share menu', share:'Share this plan', copy:'Copy link', nativeShort:'Phone share menu',
    native:'More sharing options', cta:'View on Taste Cali', story:'Instagram Story',
    menuNote:'The last option appears on compatible devices.',
    whatsappNote:'Card mock-up. WhatsApp decides how to display the link and image.',
    copyNote:'Copies the plan URL in the selected language, ready to paste into another app.',
    nativeNote:'Your phone receives the question and link and shows the apps available on your device.',
    instagramNote:'Story mock-up. Use Copy link to paste the URL into the Link sticker.',
    seeMessage:'See the message prepared by the button', copied:'Link copied', url:'Plan link',
  }
};
const views = [...document.querySelectorAll('.view')];
const channels = [...document.querySelectorAll('.channels [data-view]')];
const languageButtons = [...document.querySelectorAll('[data-language]')];
const selector = document.getElementById('plan');
const params = new URLSearchParams(location.search);
let locale = params.get('lang') === 'en' ? 'en' : 'es';
let active = views.some(view => view.id === params.get('view')) ? params.get('view') : 'menu';
if ([...selector.options].some(option => option.value === params.get('plan'))) selector.value = params.get('plan');
const status = document.getElementById('copy-status');

function selectedPlan() {
  return globalThis.TasteShareReview[Number(selector.value)][locale];
}
function preparedShare(plan) {
  const id = plan.agenda.split('#')[1];
  return globalThis.TasteCaliSEO.shareMessage(plan.title, id, locale, document.baseURI);
}
function selectView(view) {
  active = view;
  for (const section of views) section.hidden = section.id !== active;
  for (const button of channels) button.setAttribute('aria-pressed',String(button.dataset.view === active));
}
function render() {
  const labels = copy[locale];
  const plan = selectedPlan();
  const message = preparedShare(plan);
  document.documentElement.lang = locale;
  document.title = 'Taste Cali · ' + labels.title;
  status.textContent = '';
  for (const button of languageButtons) button.setAttribute('aria-pressed',String(button.dataset.language === locale));
  for (const node of document.querySelectorAll('[data-copy]')) node.textContent = labels[node.dataset.copy];
  for (const node of document.querySelectorAll('[data-plan-title]')) node.textContent = plan.title;
  for (const node of document.querySelectorAll('[data-message]')) node.textContent = message.text;
  for (const node of document.querySelectorAll('[data-agenda]')) node.href = plan.agenda;
  for (const image of document.querySelectorAll('[data-art]')) {
    image.alt = plan.cover ? plan.title : plan.alt;
    image.onerror = plan.cover ? () => {
      image.onerror = null;
      image.alt = plan.alt;
      image.src = plan.fallback;
    } : null;
    image.src = plan.cover ?? plan.fallback;
  }
}
for (const button of languageButtons) button.addEventListener('click',() => {locale = button.dataset.language; render();});
for (const button of document.querySelectorAll('[data-view]')) button.addEventListener('click',() => selectView(button.dataset.view));
selector.addEventListener('change',render);
document.getElementById('copy-button').addEventListener('click',async () => {
  const {url} = preparedShare(selectedPlan());
  try {
    await navigator.clipboard.writeText(url);
    status.textContent = copy[locale].copied;
  } catch {
    const input = document.createElement('input');
    input.value = url;
    input.readOnly = true;
    input.setAttribute('aria-label',copy[locale].url);
    status.replaceChildren(input);
    input.select();
  }
});
selectView(active);
render();
