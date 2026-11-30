// The greeting module of the answer key.
import { formatName } from './names.js';
const DEFAULT_NAME = 'world';
export function greet(name = DEFAULT_NAME) {
  const who = formatName(name);
  return `Hello, ${who}!`;
}
export const farewell = 'Goodbye';
export const farewellMessage = `Goodbye, ${DEFAULT_NAME}!`;

// The default greeting.
export const greeting = 'Goodbye';
export default greet;
export { DEFAULT_NAME };
// The end of the module.
