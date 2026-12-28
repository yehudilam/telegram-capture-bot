import { loadDbConfig } from '../src/config.js';
import { migrate } from '../src/lib/migrate.js';

await migrate(loadDbConfig());
