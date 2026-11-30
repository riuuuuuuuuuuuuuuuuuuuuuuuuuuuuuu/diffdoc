import { readFile } from 'node:fs';
const root = '/tmp/diffdoc';
const name = 'notes.txt';
const text = readFile(`${root}/${name}`, 'utf8');
export default text;
export { root, name };
