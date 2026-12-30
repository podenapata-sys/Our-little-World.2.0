export const APP_NAME = 'Our Little World';
export const TAGLINE = 'A little place made for two hearts.';
export const START_DATE = '2026-12-15';
export const TIMEZONE = 'Asia/Dhaka';
/** Set VITE_FILE_STORE=storage to use Firebase Storage, which needs the paid Blaze plan. */
export const USE_STORAGE = import.meta.env.VITE_FILE_STORE === 'storage';
/** On the free plan files share 1 GiB of database space, so they are kept small. */
export const MAX_FILE_BYTES = (USE_STORAGE ? 50 : 5) * 1024 * 1024;
export const MESSAGE_PAGE = 40;
