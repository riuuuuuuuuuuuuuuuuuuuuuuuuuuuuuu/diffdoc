import { readFile } from 'node:fs';
const root = '/tmp/diffdoc';
const encoding = 'utf8';
const name = 'notes.txt';
const text = readFile(`${root}/${name}`, 'utf8');
export default text;
