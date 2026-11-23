import { SEARCH_GENRES } from './discovery.js';

export const DEFAULT_PROFILE_PREFERENCES = { genres: [], languages: [], subtitleLanguage: '', audioLanguage: '', autoplayNext: false, onboarded: false };

export function cleanProfilePreferences(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !Object.hasOwn(DEFAULT_PROFILE_PREFERENCES, key))) throw new Error('Invalid profile preferences.');
  const { genres = [], languages = [], subtitleLanguage = '', audioLanguage = '', autoplayNext = false, onboarded = false } = value;
  if (!Array.isArray(genres) || genres.length > 8 || genres.some(item => typeof item !== 'string'
    || !SEARCH_GENRES.some(genre => genre.toLowerCase() === item.trim().toLowerCase()))) throw new Error('Choose up to 8 supported genres.');
  if (!Array.isArray(languages) || languages.length > 6 || languages.some(item => typeof item !== 'string'
    || !/^[a-z]{2}$/i.test(item))) throw new Error('Choose up to 6 language codes.');
  if (typeof autoplayNext !== 'boolean' || typeof onboarded !== 'boolean') throw new Error('Invalid viewing preferences.');
  if ([subtitleLanguage, audioLanguage].some(item => typeof item !== 'string' || !/^([a-z]{2})?$/i.test(item))) throw new Error('Choose a supported subtitle or audio language.');
  return {
    genres: [...new Set(genres.map(item => SEARCH_GENRES.find(genre => genre.toLowerCase() === item.trim().toLowerCase())))],
    languages: [...new Set(languages.map(item => item.toLowerCase()))], subtitleLanguage: subtitleLanguage.toLowerCase(), audioLanguage: audioLanguage.toLowerCase(), autoplayNext, onboarded
  };
}
