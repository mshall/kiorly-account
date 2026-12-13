/** Deferred pricing calculators (sector ROI and plan cost). Loaded only on pages with [data-calculators]. */
import { mountCalculators } from './calc';

const calcHost = document.querySelector<HTMLElement>('[data-calculators]');
if (calcHost) {
  mountCalculators(calcHost, {
    lang: calcHost.dataset.lang === 'ar' ? 'ar' : 'en',
    currency: null,
  });
}