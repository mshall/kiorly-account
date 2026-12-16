/** Deferred pricing calculators (sector ROI and plan cost). Loaded only on pages with [data-calculators]. */
import { mountCalculators } from './calc';
import { toLang } from './i18n/locales';

const calcHost = document.querySelector<HTMLElement>('[data-calculators]');
if (calcHost) {
  mountCalculators(calcHost, {
    lang: toLang(calcHost.dataset.lang),
    currency: null,
  });
}