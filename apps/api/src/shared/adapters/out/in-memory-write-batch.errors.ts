export function alreadyCommitted(): Error {
  return new Error('This write batch was already committed: begin a new one.');
}
