import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './gateway.js';

export function saveReport(name, data) {
  const directory = path.join(ROOT, 'reports');
  mkdirSync(directory, { recursive: true });
  const file = path.join(directory, name + '.json');
  writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  return file;
}
export function summarize(records) {
  const successful = records.filter((record) => record.successful && record.validationCode === 0);
  const grouped = {};
  for (const record of successful) (grouped[record.function] ||= []).push(record.confirmationMs);
  return Object.fromEntries(Object.entries(grouped).map(([name, values]) => {
    values.sort((a, b) => a - b);
    return [name, {
      count: values.length,
      minMs: values[0],
      meanMs: values.reduce((sum, value) => sum + value, 0) / values.length,
      medianMs: (values[Math.floor((values.length - 1) / 2)] + values[Math.floor(values.length / 2)]) / 2,
      p95Ms: values[Math.ceil(values.length * 0.95) - 1],
      maxMs: values.at(-1),
    }];
  }));
}
