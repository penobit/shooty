// Export the same map definitions used by the browser for the Go server.
import { writeFile } from 'node:fs/promises';
import { MAPS } from '../js/maps/definitions.ts';

await writeFile('server/internal/maps/maps.json', `${JSON.stringify(MAPS)}\n`);
