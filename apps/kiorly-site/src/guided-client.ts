/** Entry of the guided sandbox script (/try/ only, so the main site script stays small). */
import { mountGuided } from './guided-ui';
import { toLang } from './i18n/locales';

mountGuided(toLang(document.documentElement.lang));
