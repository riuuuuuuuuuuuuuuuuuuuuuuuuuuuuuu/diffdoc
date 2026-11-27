// The code pair of the syntax colours check (Stage 12 Part E2): the pair of Part E1, made on
// demand like the other pairs the browser checks use (the folder is gitignored).
//
// It is a real JavaScript module and a real Python script, each with the five kinds of change a
// code file can have: a word changed, a line added, a line removed, an indentation changed and an
// empty line added.
//
// Usage: node tools/browser-checks/make-code-pair.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const here = fileURLToPath(new URL('./pairs/code/', import.meta.url));
mkdirSync(here, { recursive: true });

const OLD_JS = `'use strict';

const DEFAULT_TAX_RATE = 0.2;
const CURRENCY = 'USD';

function formatMoney(amount) {
  return \`\${CURRENCY} \${amount.toFixed(2)}\`;
}

class Item {
  constructor(name, price, quantity = 0) {
    this.name = name;
    this.price = price;
    this.quantity = quantity;
  }

  get value() {
    return this.price * this.quantity;
  }
}

class Inventory {
  constructor() {
    this.items = [];
  }

  add(item) {
    this.items.push(item);
    return this;
  }

  remove(name) {
    const before = this.items.length;
    this.items = this.items.filter((item) => item.name !== name);
    return before - this.items.length;
  }

  find(name) {
    return this.items.find((item) => item.name === name) ?? null;
  }

  total() {
    return this.items.reduce((sum, item) => sum + item.value, 0);
  }

  withTax(rate = DEFAULT_TAX_RATE) {
    return this.total() * (1 + rate);
  }
}

function readCsv(text) {
  const rows = text.trim().split('\\n');
  const header = rows.shift().split(',');
  return rows.map((row) => {
    const cells = row.split(',');
    return Object.fromEntries(header.map((name, i) => [name, cells[i]]));
  });
}

function buildInventory(text) {
  const inventory = new Inventory();
  for (const row of readCsv(text)) {
    inventory.add(new Item(row.name, Number(row.price), Number(row.quantity)));
  }
  return inventory;
}

module.exports = { Inventory, Item, buildInventory, formatMoney };

if (require.main === module) {
  const inventory = buildInventory('name,price,quantity\\nbolt,1.5,40\\nnut,0.25,200');
  console.log(inventory.total().toFixed(2));
  console.log(formatMoney(inventory.withTax()));
}
`;

/** The new file: a word changed (line 3), an empty line added (15), a line added (26), an indentation changed (45), a line removed (73). */
const NEW_JS = OLD_JS
  .replace('const DEFAULT_TAX_RATE = 0.2;', 'const DEFAULT_TAX_RATE = 0.25;')
  .replace('    this.quantity = quantity;\n', '    this.quantity = quantity;\n\n')
  .replace('    this.items = [];\n', '    this.items = [];\n    this.lastChange = null;\n')
  .replace('    return this.items.reduce((sum, item) => sum + item.value, 0);', '      return this.items.reduce((sum, item) => sum + item.value, 0);')
  .replace('  console.log(formatMoney(inventory.withTax()));\n', '');

const OLD_PY = `"""Small sales report: read a CSV of sales and print a summary."""

import csv
import sys
from collections import defaultdict


def load_records(path):
    records = []
    with open(path, newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            records.append(row)
    return records


def total_value(records):
    total = 0
    for record in records:
        total = total + float(record["value"])
    return total


def group_by_kind(records):
    groups = defaultdict(list)
    for record in records:
        kind = record["kind"]
        groups[kind].append(record)
    return groups


def average_value(records):
    if not records:
        return 0.0
    return total_value(records) / len(records)


def print_report(records):
    print(f"records: {len(records)}")
    for kind, group in sorted(group_by_kind(records).items()):
        print(f"{kind}: {average_value(group):.2f}")


def main(argv):
    if len(argv) < 2:
        print("usage: report.py <sales.csv>")
        return 1
    records = load_records(argv[1])
    print_report(records)
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
`;

/** The new file: an indentation changed (line 12), a word changed (19), a line removed (26), an empty line added (33), a line added (39). */
const NEW_PY = OLD_PY
  .replace('            records.append(row)\n', '                records.append(row)\n')
  .replace('float(record["value"])', 'float(record["amount"])')
  .replace('        kind = record["kind"]\n', '')
  .replace('        groups[kind].append(record)', '        groups[record["kind"]].append(record)')
  .replace('        return 0.0\n    return total_value', '        return 0.0\n\n    return total_value')
  .replace('    print(f"records: {len(records)}")\n', '    print(f"records: {len(records)}")\n    print(f"total: {total_value(records):.2f}")\n');

const files = { 'old.js': OLD_JS, 'new.js': NEW_JS, 'old.py': OLD_PY, 'new.py': NEW_PY };
for (const [name, text] of Object.entries(files)) {
  writeFileSync(join(here, name), text);
  console.log(`${join(here, name)}: ${Buffer.byteLength(text)} bytes`);
}
