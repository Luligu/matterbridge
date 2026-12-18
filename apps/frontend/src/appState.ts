// Frontend utils
import { MbfLsk } from './utils/localStorage';

// Global debug flag
export let debug = false;
export const toggleDebug = () => {
  debug = !debug;
};

export const enableWindows = false;

// Discard the old Desktop site override so the viewport determines the layout.
localStorage.removeItem(MbfLsk['enable-mobile']);
export const enableMobile = true;

export let wssPassword: string | undefined;
export const setWssPassword = (password: string) => {
  wssPassword = password;
};

export let isIngress = false;
export const setIsIngress = (value: boolean) => {
  isIngress = value;
};

export let basePath = '/';
export const setBasePath = (value: string) => {
  basePath = value;
};
