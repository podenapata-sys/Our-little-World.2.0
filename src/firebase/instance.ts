import { createBackend, isConfigured } from './firebase';

export { isConfigured };
export const backend = isConfigured ? createBackend() : null;
