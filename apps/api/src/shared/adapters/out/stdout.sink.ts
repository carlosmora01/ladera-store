export function writeToStdout(line: string): void {
  process.stdout.write(`${line}\n`);
}
