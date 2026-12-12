export const LENS_ACCOUNT_KEY = 'localcrosspost.lens-account'

export const getStoredLensAccount = () => localStorage.getItem(LENS_ACCOUNT_KEY) || ''
