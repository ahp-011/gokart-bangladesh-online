/** Everyone wears the track's red race jacket, so drivers are told apart by kart and helmet. */
export interface Livery { name: string; body: string; accent: string; helmet: string; number: number; driver: string }

/** The first is only a default: the player picks one, and the computer drivers take the others. */
export const LIVERIES: Livery[] = [
  { name: 'GoKart yellow', body: '#ffbf00', accent: '#141414', helmet: '#ffc20a', number: 1, driver: 'Rafi' },
  { name: 'Coal black', body: '#17181a', accent: '#ffc80b', helmet: '#eceae4', number: 7, driver: 'Nadia' },
  { name: 'Courtside blue', body: '#1583c9', accent: '#f0701c', helmet: '#1c3fa8', number: 3, driver: 'Tanvir' },
  { name: 'Burnt orange', body: '#ea5f14', accent: '#1b4f8f', helmet: '#e4e02a', number: 11, driver: 'Sadia' },
  { name: 'Race red', body: '#c5151c', accent: '#f1efe8', helmet: '#c5151c', number: 5, driver: 'Arif' },
  { name: 'Pit white', body: '#eceae4', accent: '#c5151c', helmet: '#22252a', number: 9, driver: 'Imran' },
];
