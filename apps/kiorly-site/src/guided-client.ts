/** Entry of the guided sandbox script (/try/ only, so the main site script stays small). */
import { mountGuided } from './guided-ui';

mountGuided(document.documentElement.lang === 'ar' ? 'ar' : 'en');
