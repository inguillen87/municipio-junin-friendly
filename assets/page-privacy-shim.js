// Acceso liviano a la privacidad de la pestaña oculta (assets/page-privacy.js) para paquetes con presupuesto de peso
// (islas de React de parámetros). No duplica la lógica: lee el control compartido que page-privacy.js instala en la
// página, que la carga aparte (<script type="module" src="assets/page-privacy.js">).
export const PAGE_PRIVACY_EVENT = 'municontrol:page-privacy';
export const pageWithdrawn = () => Boolean(globalThis.MuniControlPagePrivacy?.withdrawn());
export const pageWithdrawnMessage = (extra = '') => globalThis.MuniControlPagePrivacy?.message(extra) ?? 'Por seguridad se retiraron los datos.' + (extra ? ' ' + extra : '');
