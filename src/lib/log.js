function write(level, message, error) {
  const line = `${new Date().toISOString()} ${level} ${message}`;
  const stream = level === 'ERROR' ? console.error : console.log;
  stream(error ? `${line}: ${error.stack ?? error}` : line);
}

export const log = {
  info: (message) => write('INFO', message),
  error: (message, error) => write('ERROR', message, error),
};
